// Who works on a run now, and what has to be tidied up when that program ends in the middle, such as after
// a crash or when somebody closes the terminal. Everything for that is on the disk before it is needed.
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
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
import { photographAsText, photographFromText, type Photograph } from './read-only.js';
import { writeWhole } from './whole-file.js';

interface Running {
  /** The program that works on the run, also while it only waits between two sessions. */
  owner: Owner;
  /** How to find the programs of its session, if there is one. */
  traces?: Traces;
}

/** The project before a session that may only read, until somebody has compared it. */
interface Before {
  purpose: string;
  photograph: string;
}

export class Interrupted {
  readonly #running: string;
  readonly #before: string;

  constructor(folder: string) {
    this.#running = join(folder, 'running.json');
    this.#before = join(folder, 'before.json');
  }

  /**
   * Takes the run for this program, until `release`. Refuses when another program has it. What an ended one
   * left behind is stopped first. Otherwise two agents would work on the same project.
   */
  async claim(): Promise<void> {
    for (;;) {
      if (this.#create()) return;
      const text = await this.#runningText();
      if (text === undefined) continue;
      await this.#stopLeft(JSON.parse(text) as Running);
      this.#remove(text);
    }
  }

  release(): void {
    rmSync(this.#running, { force: true });
  }

  /** A session runs, and these are its programs so far. Without them, only the run goes on. */
  runs(traces?: Traces): void {
    const running: Running = { owner: thisProgram(), ...(traces ? { traces } : {}) };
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
      const text = this.#text(this.#running);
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
    if (this.#text(aside) === text) rmSync(aside, { force: true });
    else renameSync(aside, this.#running);
  }

  keepPicture(purpose: string, photo: Photograph): void {
    const before: Before = { purpose, photograph: photographAsText(photo) };
    writeWhole(this.#before, JSON.stringify(before));
  }

  /** The project before a session that nobody has compared yet. */
  picture(): { purpose: string; photo: Photograph } | undefined {
    const text = this.#text(this.#before);
    if (text === undefined) return undefined;
    if (!isJson(text)) throw unreadable(this.#before);
    const before = JSON.parse(text) as Before;
    return { purpose: before.purpose, photo: photographFromText(before.photograph) };
  }

  /** Where the project before a session is kept. */
  get pictureFile(): string {
    return this.#before;
  }

  pictureIsCompared(): void {
    rmSync(this.#before, { force: true });
  }

  async #stopLeft({ owner, traces }: Running): Promise<void> {
    // After a new start of the computer, nothing is left, and the numbers belong to others.
    if (!isSameSystem(owner)) return;
    const { list } = await allPrograms().catch((error: unknown) => {
      const why = error instanceof Error ? error.message : String(error);
      throw new Problem(
        `Nobody can tell if another program still works on this run, because the programs of this computer could not be listed: ${why}`,
        'Start the run again. If it stays, restart the computer.',
      );
    });
    if (isStillRunning(owner, list))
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

  #text(file: string): string | undefined {
    try {
      return readFileSync(file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw error;
    }
  }
}

function isJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

const unreadable = (file: string) =>
  new Problem(
    `The file ${file} cannot be read. It says what an interrupted session left behind.`,
    'Make sure that no session of this run is working any more, and that the project is as you want it. Then delete the file.',
  );
