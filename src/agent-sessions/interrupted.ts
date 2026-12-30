// Who works on a run now, and which programs of a session can still be there. Both are on the disk before
// they are needed, because this program can end at any time, such as after a crash or when somebody closes
// the terminal.
import { renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { Problem } from '../messages/index.js';
import {
  allPrograms,
  isSameSystem,
  isStillRunning,
  ProgramTree,
  thisProgram,
  type Owner,
  type Traces,
} from './programs.js';
import { isJson, textOf, unreadable, writeWhole } from './whole-file.js';

interface Running {
  /** The program that works on the run, also while it only waits between two sessions. */
  owner?: Owner;
  /** How to find the programs of a session that has not ended for certain. */
  traces?: Traces;
}

export class Interrupted {
  readonly #running: string;
  #isLeft = false;

  constructor(folder: string) {
    this.#running = join(folder, 'running.json');
  }

  /**
   * Takes the run for this program, until `release`. Refuses when another program has it. What a session
   * left behind is stopped first. Otherwise two agents would work on the same project.
   */
  async claim(): Promise<void> {
    this.#isLeft = false;
    for (;;) {
      if (this.#create()) return;
      const text = await this.#runningText();
      if (text === undefined) continue;
      await this.#stopLeft(JSON.parse(text) as Running);
      this.#remove(text);
    }
  }

  release(): void {
    if (!this.#isLeft) rmSync(this.#running, { force: true });
  }

  /** A session runs, and these are its programs so far. Without them, only the run goes on. */
  runs(traces?: Traces): void {
    this.#write({ owner: thisProgram(), ...(traces ? { traces } : {}) });
  }

  /** Nobody works on the run any more, but programs of its last session can still be there. */
  leaves(traces: Traces): void {
    this.#isLeft = true;
    this.#write({ traces });
  }

  /** If the last session has not ended for certain. Then nobody can say yet what it changed. */
  get isLeft(): boolean {
    return this.#isLeft;
  }

  #write(running: Running): void {
    writeWhole(this.#running, JSON.stringify(running));
  }

  /** Only one program can make the file. */
  #create(): boolean {
    const running: Running = { owner: thisProgram() };
    try {
      writeFileSync(this.#running, JSON.stringify(running), { flag: 'wx', mode: 0o600 });
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
      throw error;
    }
  }

  /** Somebody can be writing the file in this moment, so half of it is no reason to give up at once. */
  async #runningText(): Promise<string | undefined> {
    for (let tries = 0; ; tries++) {
      const text = textOf(this.#running);
      if (text === undefined || isJson(text)) return text;
      if (tries === 50) throw unreadable(this.#running);
      await sleep(100);
    }
  }

  /** Another program can have taken the run in the meantime. Then its file stays. */
  #remove(text: string): void {
    const aside = `${this.#running}.${process.pid}.old`;
    try {
      renameSync(this.#running, aside);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }
    if (textOf(aside) === text) rmSync(aside, { force: true });
    else renameSync(aside, this.#running);
  }

  async #stopLeft({ owner, traces }: Running): Promise<void> {
    // After a new start of the computer, nothing is left, and the numbers belong to others.
    if (owner && isSameSystem(owner) && isStillRunning(owner, (await allPrograms()).list))
      throw new Problem(
        `This run is already going on in another program, which has the number ${owner.pid}.`,
        'Wait until it is done, or end that program first.',
      );
    const left = traces ? await ProgramTree.stopLeft(traces) : [];
    if (left.length === 0) return;
    const names = left.map(({ pid, name }) => `${pid} (${name})`).join(', ');
    throw new Problem(
      `A session was interrupted, and some of its programs could not be stopped: ${names}`,
      'End them yourself, and start the run again. It goes on where it stopped.',
    );
  }
}
