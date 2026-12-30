// What is kept of each session. Everything here goes through `Secrets` before it is written.
import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Problem } from '../messages/index.js';
import type { AgentEvent, Failure, Result } from './contract.js';
import { isPart } from './parts.js';
import type { Secrets } from './secrets.js';
import { clockTime, firstLine, sessionsAsText } from './text.js';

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

/** From one start or continue of a session to its next end. */
export interface PartOfSession {
  purpose: string;
  started: string;
  ended?: string;
  outcome?: 'done' | Failure;
  /** Why it ended early. */
  reason?: string;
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
  /** What a session changed that may only read. The changes were put back. */
  setAside?: { what: string[]; folder: string }[];
}

export interface RunRecord {
  version: 1;
  state: State;
  /** How long the run worked or waited so far, in milliseconds. */
  worked: number;
  sessions: SessionRecord[];
}

export const RECORD = 'sessions.json';
export const READABLE = 'sessions.txt';

/** Other programs may be reading the file, and Windows does not let us replace it in that moment. */
function writeWhole(file: string, text: string): void {
  writeFileSync(`${file}.new`, text);
  for (let tries = 1; ; tries++)
    try {
      renameSync(`${file}.new`, file);
      return;
    } catch (error) {
      if (tries === 40) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
}

function readRecord(folder: string): RunRecord {
  const file = join(folder, RECORD);
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      return { version: 1, state: { is: 'resting' }, worked: 0, sessions: [] };
    throw error;
  }
  try {
    const record: unknown = JSON.parse(text);
    if (isPart(record) && record.version === 1 && Array.isArray(record.sessions))
      return record as unknown as RunRecord;
  } catch {
    // The same message as for another form.
  }
  throw new Problem(
    `The record of this run in ${file} cannot be read.`,
    'Put back the file from a backup, or start a new run. The logs next to it are still complete.',
  );
}

const fileName = (number: number, purpose: string) => {
  const words = purpose.toLowerCase().match(/[a-z0-9]+/g) ?? ['session'];
  return `${String(number).padStart(3, '0')}-${words.join('-').slice(0, 50).replace(/-$/, '')}`;
};

export class Records {
  readonly folder: string;
  readonly record: RunRecord;
  readonly #secrets: Secrets;

  /** Opens the record of a run, or begins one. */
  constructor(folder: string, secrets: Secrets) {
    mkdirSync(folder, { recursive: true });
    this.folder = folder;
    this.#secrets = secrets;
    this.record = readRecord(folder);
    for (const { parts } of this.record.sessions)
      for (const part of parts)
        if (part.outcome === undefined)
          Object.assign(part, {
            outcome: 'other',
            reason: 'The program itself ended while this session was running.',
          });
  }

  /** What all sessions cost together. Each reports its cost with everything before, so it counts once. */
  get cost(): number {
    return this.record.sessions.reduce((sum, { cost }) => sum + (cost ?? 0), 0);
  }

  save(): void {
    const cleaned = this.#secrets.cleanAll(this.record) as RunRecord;
    writeWhole(join(this.folder, RECORD), `${JSON.stringify(cleaned, null, 2)}\n`);
    writeWhole(join(this.folder, READABLE), `${sessionsAsText(cleaned)}\n`);
  }

  /** The session that worked on this purpose last, when it did not get to an end. */
  unfinished(purpose: string): SessionRecord | undefined {
    const lastPart = ({ parts }: SessionRecord) =>
      parts.findLast((part) => part.purpose === purpose);
    const session = this.record.sessions.findLast((one) => lastPart(one) !== undefined);
    return session && lastPart(session)?.outcome !== 'done' ? session : undefined;
  }

  /** Begins a session, or the next part of one. */
  begin(purpose: string, agent: string, now: number, session = this.#new(purpose, agent)): PartLog {
    return new PartLog(this, this.#secrets, session, purpose, now);
  }

  #new(purpose: string, agent: string): SessionRecord {
    const number = (this.record.sessions.at(-1)?.number ?? 0) + 1;
    const name = fileName(number, this.#secrets.clean(purpose));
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
  readonly #secrets: Secrets;

  constructor(
    records: Records,
    secrets: Secrets,
    session: SessionRecord,
    purpose: string,
    now: number,
  ) {
    this.#records = records;
    this.#secrets = secrets;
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
    const text = `${from === 'errors' ? 'errors: ' : ''}${this.#secrets.cleanLine(line)}\n`;
    appendFileSync(join(this.#records.folder, this.session.log), text);
  }

  /** One readable line, and the same line for whoever watches. */
  step(text: string, now: number): string {
    // Cleaned before it is made shorter, because half of a secret would not be found.
    const line = firstLine(this.#secrets.clean(text));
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
        return this.step(`It waits, because ${event.reason}.`, now);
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
    if (!result.ok) this.#part.reason = this.#secrets.clean(result.reason);
    this.step(result.ok ? '--- It is done.' : `--- It ended early: ${result.reason}`, now);
    this.#records.save();
  }
}
