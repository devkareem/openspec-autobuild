// What is kept of each session. Whoever writes something here has replaced the secrets in it before.
// What is read back is never changed, so that a run finds everything again.
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { Problem } from '../messages/index.js';
import type { AgentEvent, Failure, Result } from './contract.js';
import { isPart } from './parts.js';
import { clockTime, firstLine, sentence, sessionsAsText } from './text.js';
import { isJson, textOf, writeWhole } from './whole-file.js';

/** What a person has to do before the run can go on. */
export interface NeedsYou {
  message: string;
  next: string;
}

/** Times are texts such as 2026-01-05T10:00:00.000Z. */
export type State =
  | { is: 'resting' }
  | { is: 'working'; since: string; purpose: string }
  | { is: 'waiting'; since: string; purpose: string; reason: string; until?: string }
  | { is: 'paused'; since: string; purpose: string; needsYou: NeedsYou };

/** What a step gives back that is done. */
export interface Answer {
  text: string;
  data?: unknown;
  /** What a session changed that may only read, and what of it stays. */
  setAside: string[];
  stays: string[];
}

/** From one start or continue of a session to its next end. */
export interface PartOfSession {
  purpose: string;
  started: string;
  ended?: string;
  outcome?: 'done' | Failure;
  /** Why it ended early. */
  reason?: string;
  /** Programs that went on after its end. They were stopped then. */
  left?: string[];
  /** Only until somebody has got it, because this program can end in between, or something else can fail. */
  answer?: Answer;
}

/** One conversation with the agent, also when it was continued many times. */
export interface SessionRecord {
  number: number;
  agent: string;
  /** The agent's own name for it. */
  id?: string;
  /** In dollars, as the agent reported it last for the whole session. It is an estimate and not a bill. */
  cost?: number;
  /** A part ended without telling its cost, so the real cost is higher. */
  costIsIncomplete?: true;
  /** The complete output of the agent. */
  log: string;
  /** One readable line for each step. */
  steps: string;
  parts: PartOfSession[];
  /** What a session changed that may only read. It was put back, and an open one only in part so far. */
  setAside?: { what: string[]; folder: string; isOpen?: true }[];
  /** For a session that may only read: what the comparison does not cover. */
  onlyRead?: {
    /** Files that Git ignores and that were changed. They stay as they are. */
    stays: string[];
    /** Folders that Git ignores, links to folders, and ignored files that could not be read. */
    notLookedInto: string[];
  };
}

export interface RunRecord {
  version: 1;
  state: State;
  /** When this was written. While a session runs, that is at least every 30 seconds. */
  saved: string;
  /** How long the run worked or waited so far, in milliseconds. */
  worked: number;
  sessions: SessionRecord[];
}

export const RECORD = 'sessions.json';
export const READABLE = 'sessions.txt';

/** If everything is there that the program counts with. Somebody can have changed the file by hand. */
const isRecord = (record: unknown): boolean =>
  isPart(record) &&
  record.version === 1 &&
  isPart(record.state) &&
  typeof record.saved === 'string' &&
  typeof record.worked === 'number' &&
  Array.isArray(record.sessions) &&
  record.sessions.every(
    (session) =>
      isPart(session) &&
      typeof session.number === 'number' &&
      typeof session.log === 'string' &&
      typeof session.steps === 'string' &&
      Array.isArray(session.parts) &&
      session.parts.every((part) => isPart(part) && typeof part.purpose === 'string'),
  );

function readRecord(folder: string, saved: string): RunRecord {
  const file = join(folder, RECORD);
  // The readable one is written after the other. So when only that is there, this is no new run. It has to be
  // the first to be looked at, because another program can begin the run in this moment.
  const isNew = textOf(join(folder, READABLE)) === undefined;
  const text = textOf(file);
  if (text === undefined && isNew)
    return { version: 1, state: { is: 'resting' }, saved, worked: 0, sessions: [] };
  if (text !== undefined && isJson(text)) {
    const record: unknown = JSON.parse(text);
    if (isRecord(record)) return record as RunRecord;
  }
  throw new Problem(
    `The record of this run in ${file} ${text === undefined ? 'is not there any more' : 'cannot be read'}.`,
    'Put back the file from a backup, or start a new run in another folder. The logs next to it are still complete.',
  );
}

const fileName = (number: number, purpose: string) => {
  const words = purpose.toLowerCase().match(/[a-z0-9]+/g) ?? ['session'];
  return `${String(number).padStart(3, '0')}-${words.join('-').slice(0, 50).replace(/-$/, '')}`;
};

export class Records {
  readonly folder: string;
  record: RunRecord;
  readonly #now: () => number;

  /** Opens the record of a run, or begins one. This changes nothing, so others can read it at any time. */
  constructor(folder: string, now: () => number) {
    try {
      mkdirSync(folder, { recursive: true });
    } catch (error) {
      throw new Problem(
        `The folder of the run cannot be made: ${error instanceof Error ? error.message : folder}`,
        'Choose another folder for the run.',
      );
    }
    this.folder = folder;
    this.#now = now;
    this.record = this.#read();
  }

  #read(): RunRecord {
    return readRecord(this.folder, new Date(this.#now()).toISOString());
  }

  /** Reads it anew when this program goes on with the run. What has no end then was interrupted. */
  goOn(): void {
    this.record = this.#read();
    for (const session of this.record.sessions)
      for (const part of session.parts) {
        if (part.outcome !== undefined) continue;
        part.outcome = 'other';
        part.reason = 'The program itself ended while this session was running.';
        // Nobody knows the exact time, and the agent never told what this part cost.
        part.ended = this.record.saved;
        session.costIsIncomplete = true;
      }
  }

  /** What all sessions cost together. Each reports its cost with everything before, so it counts once. */
  get cost(): number {
    return this.record.sessions.reduce((sum, { cost }) => sum + (cost ?? 0), 0);
  }

  save(): void {
    this.record.saved = new Date(this.#now()).toISOString();
    writeWhole(join(this.folder, RECORD), `${JSON.stringify(this.record, null, 2)}\n`);
    writeWhole(join(this.folder, READABLE), `${sessionsAsText(this.record)}\n`);
  }

  /** The session that worked on such a purpose last. */
  last(isPurpose: (purpose: string) => boolean): SessionRecord | undefined {
    return this.record.sessions.findLast(({ parts }) =>
      parts.some(({ purpose }) => isPurpose(purpose)),
    );
  }

  /** The last part of it that was for such a purpose. */
  lastPart(isPurpose: (purpose: string) => boolean): PartOfSession | undefined {
    return this.last(isPurpose)?.parts.findLast(({ purpose }) => isPurpose(purpose));
  }

  /** Begins a session, or the next part of one. */
  begin(purpose: string, agent: string, now: number, session = this.#new(purpose, agent)): PartLog {
    return new PartLog(this, session, purpose, now);
  }

  #new(purpose: string, agent: string): SessionRecord {
    const number = (this.record.sessions.at(-1)?.number ?? 0) + 1;
    const name = fileName(number, purpose);
    const session = { number, agent, log: `${name}.log`, steps: `${name}.txt`, parts: [] };
    this.record.sessions.push(session);
    return session;
  }
}

/** Writes down one part of a session while it runs. */
export class PartLog {
  readonly session: SessionRecord;
  readonly #part: PartOfSession;
  readonly #records: Records;

  constructor(records: Records, session: SessionRecord, purpose: string, now: number) {
    this.#records = records;
    this.session = session;
    this.#part = { purpose, started: new Date(now).toISOString() };
    const word = session.parts.length ? 'continued' : 'started';
    session.parts.push(this.#part);
    this.step(`--- ${this.#part.started.slice(0, 10)}: ${word} for: ${purpose}`, now);
    records.save();
  }

  knownAs(id: string | undefined): void {
    if (id === undefined || id === this.session.id) return;
    this.session.id = id;
    this.#records.save();
  }

  /** One line of the complete output. */
  line(line: string, from: 'output' | 'errors'): void {
    const text = `${from === 'errors' ? 'errors: ' : ''}${line}\n`;
    appendFileSync(join(this.#records.folder, this.session.log), text);
  }

  /** One readable line, and the same line for whoever watches. */
  step(text: string, now: number): string {
    const line = firstLine(text);
    appendFileSync(
      join(this.#records.folder, this.session.steps),
      `${clockTime(new Date(now))}  ${line}\n`,
    );
    return line;
  }

  event(event: AgentEvent, now: number): string | undefined {
    switch (event.kind) {
      case 'text':
        return this.step(event.text, now);
      case 'tool':
        return this.step(event.about ? `${event.name}: ${event.about}` : event.name, now);
      case 'waiting':
        return this.step(sentence(`It waits, because ${event.reason}`), now);
      case 'working':
        return undefined;
    }
  }

  end(result: Result, now: number): void {
    // After a crash the agent can report nothing or zero. What it had reported before still counts.
    if (result.cost) this.session.cost = Math.max(this.session.cost ?? 0, result.cost);
    else if (!result.ok && result.failure === 'other') this.session.costIsIncomplete = true;
    this.#part.ended = new Date(now).toISOString();
    this.#part.outcome = result.ok ? 'done' : result.failure;
    if (result.ok)
      this.#part.answer = { text: result.text, data: result.data, setAside: [], stays: [] };
    else this.#part.reason = result.reason;
    if (result.left) {
      this.#part.left = result.left;
      this.step(
        `--- It left these programs running, and they were stopped: ${result.left.join(', ')}`,
        now,
      );
    }
    this.step(result.ok ? '--- It is done.' : `--- It ended early: ${result.reason}`, now);
    this.#records.save();
  }
}
