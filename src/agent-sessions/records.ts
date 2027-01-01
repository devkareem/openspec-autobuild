// What is kept of each session. Whoever writes something here has replaced the secrets in it before.
// What is read back is never changed, so that a run finds everything again.
//
// The program itself reads only the store. The files `sessions.json` and `sessions.txt` are copies of it.
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { Problem } from '../messages/index.js';
import type { AgentEvent, Failure, Result } from './contract.js';
import { Growing, show } from './shown.js';
import type { Store } from './store.js';
import { clockTime, firstLine, sentence, sessionsAsText } from './text.js';
import { textOf } from './whole-file.js';

/** What a person has to do before the run can go on. */
export interface NeedsYou {
  message: string;
  next: string;
  /** What helps to understand it, one line each, such as the last commands of a session. */
  details?: string[];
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
  /** Its version when it worked on this last. Missing when the agent did not tell it. */
  agentVersion?: string;
  /** The agent's own name for it. */
  id?: string;
  /**
   * In dollars, as the agent reported it last for the whole session. It is an estimate and not a bill.
   * Null when nobody knows it, because some agents never report it.
   */
  cost: number | null;
  /** A part ended without telling its cost, so the real cost is higher. */
  costIsIncomplete?: true;
  /** The files with the complete output of the agent. More than one only when somebody held the first. */
  logs: string[];
  /** The files with one readable line for each step. */
  steps: string[];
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
  /** The number of the program that works on the run now, for a person who wants to end it. */
  program?: number;
  /** How long the run worked or waited so far, in milliseconds. */
  worked: number;
  sessions: SessionRecord[];
}

export const RECORD = 'sessions.json';
export const READABLE = 'sessions.txt';

const fileName = (number: number, purpose: string) => {
  const words = purpose.toLowerCase().match(/[a-z0-9]+/g) ?? ['session'];
  return `${String(number).padStart(3, '0')}-${words.join('-').slice(0, 50).replace(/-$/, '')}`;
};

export class Records {
  readonly folder: string;
  readonly #store: Store;
  readonly #now: () => number;
  /** Only when this program has the run, or had it. */
  #record: RunRecord | undefined;
  #isShown = true;

  /** This changes nothing apart from making the folder, so others can open a run at any time. */
  constructor(folder: string, store: Store, now: () => number) {
    try {
      mkdirSync(folder, { recursive: true, mode: 0o700 });
    } catch (error) {
      throw new Problem(
        `The folder of the run cannot be made: ${error instanceof Error ? error.message : folder}`,
        'Choose another folder for the run.',
      );
    }
    this.folder = folder;
    this.#store = store;
    this.#now = now;
  }

  /** Whoever does not have the run sees what is shown to everybody. */
  get record(): RunRecord {
    if (this.#record) return this.#record;
    const file = join(this.folder, RECORD);
    try {
      const text = textOf(file);
      return text === undefined ? this.#empty() : (JSON.parse(text) as RunRecord);
    } catch (error) {
      throw new Problem(
        `The file ${file} cannot be read: ${error instanceof Error ? error.message : String(error)}`,
        'Try again. It is only a copy, and the next step of the run writes it anew.',
      );
    }
  }

  #empty(): RunRecord {
    const saved = new Date(this.#now()).toISOString();
    return { version: 1, state: { is: 'resting' }, saved, worked: 0, sessions: [] };
  }

  /** Reads what this run is so far, when this program has it now. What has no end then was interrupted. */
  load(): void {
    const kept = this.#store.read('record') as RunRecord | undefined;
    // The copy for people is always written later. So when only that is there, this is no new run.
    if (!kept && existsSync(join(this.folder, READABLE)))
      throw new Problem(
        `The record of this run in ${this.#store.file} is not there any more, or nothing is in it.`,
        'Put back the file from a backup, or start a new run in another folder. The logs next to it are still complete.',
      );
    if (kept && (kept.version as number) !== 1)
      throw new Problem(
        `The record of this run in ${this.#store.file} is from another version of this program.`,
        'Go on with the version that has begun the run, or start a new run in another folder.',
      );
    this.#record = kept ?? this.#empty();
    this.#record.program = process.pid;
    for (const session of this.#record.sessions)
      for (const part of session.parts) {
        if (part.outcome !== undefined) continue;
        part.outcome = 'other';
        part.reason = 'The program itself ended while this session was running.';
        // Nobody knows the exact time, and the agent never told what this part cost.
        part.ended = this.#record.saved;
        session.costIsIncomplete = true;
      }
    this.save();
  }

  /** What all sessions cost together. Each reports its cost with everything before, so it counts once. */
  get cost(): number {
    return this.record.sessions.reduce((sum, { cost }) => sum + (cost ?? 0), 0);
  }

  save(): void {
    this.record.saved = new Date(this.#now()).toISOString();
    this.#store.write('record', this.record);
    this.#isShown = false;
    this.show();
  }

  /** Shows what is new, if somebody has kept that from being shown so far. False when that is still so. */
  show(): boolean {
    this.#isShown ||= show(
      { file: join(this.folder, RECORD), text: `${JSON.stringify(this.record, null, 2)}\n` },
      { file: join(this.folder, READABLE), text: `${sessionsAsText(this.record)}\n` },
    );
    return this.#isShown;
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
  begin(
    purpose: string,
    { name, version }: { name: string; version: string | undefined },
    now: number,
    session = this.#new(purpose, name),
  ): PartLog {
    // A run can go on with another agent, which does not know this session.
    if (version !== undefined && session.agent === name) session.agentVersion = version;
    return new PartLog(this, session, purpose, now);
  }

  #new(purpose: string, agent: string): SessionRecord {
    const number = (this.record.sessions.at(-1)?.number ?? 0) + 1;
    const name = fileName(number, purpose);
    const [logs, steps] = [[`${name}.log`], [`${name}.txt`]];
    const session: SessionRecord = { number, agent, cost: null, logs, steps, parts: [] };
    this.record.sessions.push(session);
    return session;
  }
}

/** Writes down one part of a session while it runs. */
export class PartLog {
  readonly session: SessionRecord;
  readonly #part: PartOfSession;
  readonly #records: Records;
  readonly #log: Growing;
  readonly #steps: Growing;

  constructor(records: Records, session: SessionRecord, purpose: string, now: number) {
    this.#records = records;
    this.session = session;
    this.#part = { purpose, started: new Date(now).toISOString() };
    const word = session.parts.length ? 'continued' : 'started';
    session.parts.push(this.#part);
    this.#log = new Growing(records.folder, session.logs);
    this.#steps = new Growing(records.folder, session.steps);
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
    this.#log.add(`${from === 'errors' ? 'errors: ' : ''}${line}\n`);
  }

  /** One readable line, and the same line for whoever watches. */
  step(text: string, now: number): string {
    const line = firstLine(text);
    this.#steps.add(`${clockTime(new Date(now))}  ${line}\n`);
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

  /** What came out goes into the record first, because a log can also fail now, such as on a full disk. */
  end(result: Result, now: number): void {
    // After a crash the agent can report nothing or zero. What it had reported before still counts.
    if (result.cost) this.session.cost = Math.max(this.session.cost ?? 0, result.cost);
    else if (!result.ok && result.failure === 'other') this.session.costIsIncomplete = true;
    this.#part.ended = new Date(now).toISOString();
    this.#part.outcome = result.ok ? 'done' : result.failure;
    if (result.ok)
      this.#part.answer = { text: result.text, data: result.data, setAside: [], stays: [] };
    else this.#part.reason = result.reason;
    if (result.left) this.#part.left = result.left;
    this.#records.save();
  }

  /** The last lines for whoever reads the steps. */
  lastSteps(result: Result, now: number): void {
    if (result.left)
      this.step(
        `--- It left these programs running, and they were stopped: ${result.left.join(', ')}`,
        now,
      );
    this.step(result.ok ? '--- It is done.' : `--- It ended early: ${result.reason}`, now);
  }

  /** Also when something went wrong in between that has nothing to do with the session. */
  close(now: number): void {
    this.#log.close();
    this.#steps.close();
    if (this.#part.outcome !== undefined) return;
    this.#part.ended = new Date(now).toISOString();
    this.#part.outcome = 'other';
    this.#part.reason = 'Something else went wrong while this session was running.';
    this.session.costIsIncomplete = true;
  }
}
