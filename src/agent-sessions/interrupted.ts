// Who works on a run now, and which programs of a session can still be there. This program can end at any
// time, such as after a crash or when somebody closes the terminal. So the operating system decides about the
// first one, and the second one is on the disk before it is needed.
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { Problem } from '../messages/index.js';
import { Lock } from './lock.js';
import { ProgramTree, type Traces } from './programs.js';
import { isJson, textOf, unreadable, writeWhole } from './whole-file.js';

interface Running {
  /** The number of the program that works on the run, for a person who wants to end it. */
  program?: number;
  /** How to find the programs of a session that has not ended for certain. */
  traces?: Traces;
}

export class Interrupted {
  readonly #file: string;
  readonly #lock: Lock;
  #isLeft = true;

  constructor(folder: string) {
    this.#file = join(folder, 'running.json');
    this.#lock = new Lock(join(folder, 'run.lock'));
  }

  /** Takes the run for this program, until `release`. Refuses when another program has it. */
  async claim(): Promise<void> {
    if (!(await this.#lock.take()))
      throw new Problem(
        'This run is already going on in another program.',
        `Wait until it is done, or end that program first. Its number is in ${this.#file}.`,
      );
    this.#isLeft = true;
  }

  /**
   * Stops what a session left behind when it was interrupted. Otherwise two agents would work on the same
   * project. When that is not possible, the file stays for the next start.
   */
  async tidyUp(): Promise<void> {
    const text = textOf(this.#file) ?? '{}';
    if (!isJson(text)) throw unreadable(this.#file);
    const { traces } = JSON.parse(text) as Running;
    if (traces) {
      this.#write({ program: process.pid, traces });
      await this.#stopLeft(traces);
    }
    this.runs();
  }

  release(): void {
    try {
      // Without a session in it, nobody needs the file. So it does no harm when somebody holds it now.
      if (!this.#isLeft) rmSync(this.#file, { force: true });
    } catch {
      // The next one who takes the run writes it anew.
    }
    this.#lock.release();
  }

  /** A session runs, and these are its programs so far. Without them, only the run goes on. */
  runs(traces?: Traces): void {
    this.#write({ program: process.pid, ...(traces ? { traces } : {}) });
    this.#isLeft = false;
  }

  /** Programs of the last session can still be there. */
  leaves(traces: Traces): void {
    this.#isLeft = true;
    this.#write({ traces });
  }

  /** If the last session has not ended for certain. Then nobody can say yet what it changed. */
  get isLeft(): boolean {
    return this.#isLeft;
  }

  #write(running: Running): void {
    writeWhole(this.#file, JSON.stringify(running));
  }

  async #stopLeft(traces: Traces): Promise<void> {
    const left = await ProgramTree.stopLeft(traces);
    if (left.length === 0) return;
    const names = left.map(({ pid, name }) => `${pid} (${name})`).join(', ');
    throw new Problem(
      `A session was interrupted, and some of its programs could not be stopped: ${names}`,
      'End them yourself, and start the run again. It goes on where it stopped.',
    );
  }
}
