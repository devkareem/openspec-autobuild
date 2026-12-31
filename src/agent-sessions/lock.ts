import type { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';
import { Problem } from '../messages/index.js';

/** What SQLite says when another program holds the file. The other bits of the number tell more about it. */
const isBusy = (error: unknown) => ((error as { errcode?: number }).errcode ?? 0) % 256 === 5;

function openWithSqlite(file: string): DatabaseSync {
  // Node prints a warning for programmers when somebody uses this for the first time, because its form can
  // still change. A person who starts a run can do nothing with that.
  const real = Object.getOwnPropertyDescriptor(process, 'emitWarning');
  process.emitWarning = () => undefined;
  try {
    const sqlite = process.getBuiltinModule('node:sqlite') as
      typeof import('node:sqlite') | undefined;
    if (!sqlite) throw new Error('This Node comes without SQLite.');
    return new sqlite.DatabaseSync(file);
  } finally {
    if (real) Object.defineProperty(process, 'emitWarning', real);
    else Reflect.deleteProperty(process, 'emitWarning');
  }
}

/** Those that this program holds. Without this, Node could clean one up, and the file would be free. */
const held = new Set<Lock>();

/**
 * A file that only one program can hold. The operating system decides who that is, and lets go of it when that
 * program ends, however it ends. So nobody has to find out if the other one is still there, and nobody can
 * come in between.
 *
 * Node has no locks of its own, but it brings SQLite along, which uses those of each system. Nothing is ever
 * written into the file. It stays there, because somebody else could be about to hold it.
 */
export class Lock {
  readonly #file: string;
  #held: DatabaseSync | undefined;

  constructor(file: string) {
    this.#file = file;
  }

  /** False when another program holds it. */
  async take(): Promise<boolean> {
    // Two that come at once can refuse each other, and the system can need a moment after an end.
    for (let tries = 1; ; tries++) {
      if (this.#tryOnce()) return true;
      if (tries === 10) return false;
      await sleep(50 + Math.random() * 100);
    }
  }

  #tryOnce(): boolean {
    let opened: DatabaseSync | undefined;
    try {
      opened = openWithSqlite(this.#file);
      opened.exec('PRAGMA journal_mode = OFF; BEGIN EXCLUSIVE');
      this.#held = opened;
      held.add(this);
      return true;
    } catch (error) {
      opened?.close();
      if (isBusy(error)) return false;
      throw new Problem(
        `Nobody can tell if another program works on this run, because ${this.#file} cannot be locked: ${error instanceof Error ? error.message : String(error)}`,
        'Choose a folder for the run that is on a disk of this computer. If it is on one, make sure that no program works on this run, and delete that file.',
      );
    }
  }

  release(): void {
    this.#held?.close();
    this.#held = undefined;
    held.delete(this);
  }
}
