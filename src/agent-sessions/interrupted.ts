// What has to be tidied up when the program itself ends in the middle of a session, such as after a crash
// or when somebody closes the terminal. Everything for that is on the disk before it is needed.
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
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
  /** The program that follows the session. */
  owner: Owner;
  traces: Traces;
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

  /** A session runs, and these are its programs so far. */
  runs(traces: Traces): void {
    const running: Running = { owner: thisProgram(), traces };
    writeWhole(this.#running, JSON.stringify(running));
  }

  /** It has ended, and this program knows how. */
  ended(): void {
    rmSync(this.#running, { force: true });
  }

  keepPicture(purpose: string, photo: Photograph): void {
    const before: Before = { purpose, photograph: photographAsText(photo) };
    writeWhole(this.#before, JSON.stringify(before));
  }

  /** The project before a session that nobody has compared yet. */
  picture(): { purpose: string; photo: Photograph } | undefined {
    const before = this.#read(this.#before) as Before | undefined;
    return before && { purpose: before.purpose, photo: photographFromText(before.photograph) };
  }

  pictureIsCompared(): void {
    rmSync(this.#before, { force: true });
  }

  /**
   * Stops what is left of a session that nobody follows any more. Otherwise two agents would work on the
   * same project. When the program that follows it is still there, nothing is interrupted.
   */
  async stopLeft(): Promise<void> {
    const running = this.#read(this.#running) as Running | undefined;
    if (!running) return;
    const { owner, traces } = running;
    if (isSameSystem(traces)) {
      const { list } = await allPrograms().catch((error: unknown) => {
        const why = error instanceof Error ? error.message : String(error);
        throw new Problem(
          `A session was interrupted, and nobody can tell if it still works, because the programs of this computer could not be listed: ${why}`,
          'Start the run again. If it stays, restart the computer.',
        );
      });
      if (isStillRunning(owner, list))
        throw new Problem(
          `This run is already going on in another program, which has the number ${owner.pid}.`,
          'Wait until it is done, or end that program first.',
        );
      const left = await ProgramTree.stopLeft(traces);
      if (left.length) {
        const names = left.map(({ pid, name }) => `${pid} (${name})`).join(', ');
        throw new Problem(
          `A session was interrupted, and some of its programs could not be stopped: ${names}`,
          'End them yourself, and start the run again. It goes on where it stopped.',
        );
      }
    }
    this.ended();
  }

  #read(file: string): unknown {
    let text: string;
    try {
      text = readFileSync(file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw error;
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new Problem(
        `The file ${file} cannot be read. It says what an interrupted session left behind.`,
        'Make sure that no session of this run is working any more, and that the project is as you want it. Then delete the file.',
      );
    }
  }
}
