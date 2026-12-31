// What a run has to know itself, in one file that only one program can have at a time.
//
// The operating system decides who has it, and lets go of it when that program ends, however it ends. So
// nobody has to find out if the other one is still there, and nobody can come in between. As long as a
// program has it, nobody else can keep it from writing. The files that people and other programs read are
// only copies.
import type { DatabaseSync } from 'node:sqlite';
import { closeSync, openSync } from 'node:fs';
import { join, toNamespacedPath } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { Problem } from '../messages/index.js';

/** The reason in SQLite's own numbers. The other bits tell more about it. */
const reasonOf = (error: unknown) => ((error as { errcode?: number }).errcode ?? 0) % 256;
const [BUSY, READ_ONLY, INPUT_OUTPUT, CANNOT_OPEN] = [5, 8, 10, 14];
const wordsOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Between two tries, in milliseconds. */
const pause = () => 50 + Math.random() * 100;
/** Two that come at once can refuse each other, and the system can need a moment after an end. */
const TRIES_WHEN_BUSY = 10;
/** Something like a virus scanner or a backup can hold the file for some seconds. */
const TRIES_WHEN_HELD = 100;

/**
 * Makes the file when it is not there, so that only the person may read it. SQLite would let everybody, and
 * it gives the second file that it needs the same rights. An existing file must not be opened here: on Linux,
 * closing it would take the lock from another `Store` in this program.
 */
function makePrivate(file: string): void {
  try {
    closeSync(openSync(file, 'wx', 0o600));
  } catch {
    // It is there already. If something else is wrong, SQLite says so.
  }
}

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

/** Those that this program has. Without this, Node could clean one up, and the file would be free. */
const held = new Set<Store>();

export class Store {
  readonly file: string;
  #db: DatabaseSync | undefined;

  constructor(folder: string) {
    this.file = join(folder, 'run.db');
  }

  /** Takes the run for this program, until `close`. False when another program has it. */
  async open(): Promise<boolean> {
    for (let tries = 1; ; tries++) {
      try {
        this.#openOnce();
        return true;
      } catch (error) {
        const reason = reasonOf(error);
        if (reason === BUSY && tries >= TRIES_WHEN_BUSY) return false;
        const isHeld = [BUSY, READ_ONLY, INPUT_OUTPUT, CANNOT_OPEN].includes(reason);
        if (!isHeld) throw this.#unreadable(error);
        if (tries >= TRIES_WHEN_HELD)
          throw new Problem(
            `The record of this run in ${this.file} cannot be opened: ${wordsOf(error)}`,
            'Make sure that this program may write into that folder, that it is on a disk of this computer, and that no other program holds the file. Then start the run again.',
          );
      }
      await sleep(pause());
    }
  }

  #openOnce(): void {
    // With this form, Windows takes paths of every length.
    const file = toNamespacedPath(this.file);
    makePrivate(file);
    const db = openWithSqlite(file);
    try {
      // In this mode, SQLite keeps the lock until the file is closed. Nothing is written yet, because
      // somebody could have to put back a file that is broken or gone. But it has to be possible: when
      // somebody holds the file, SQLite opens it only for reading, and says so only when it should write.
      db.exec(
        'PRAGMA locking_mode = EXCLUSIVE; BEGIN EXCLUSIVE; CREATE TABLE never_kept (x); ROLLBACK',
      );
    } catch (error) {
      db.close();
      throw error;
    }
    this.#db = db;
    held.add(this);
  }

  close(): void {
    this.#db?.close();
    this.#db = undefined;
    held.delete(this);
  }

  get #opened(): DatabaseSync {
    if (!this.#db) throw new Error('This program does not have the run.');
    return this.#db;
  }

  /** Undefined when nothing has this name. */
  read(name: string): unknown {
    const db = this.#opened;
    try {
      const isNew = !db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'kept'").get();
      if (isNew) return undefined;
      const row = db.prepare('SELECT value FROM kept WHERE name = ?').get(name);
      return row === undefined ? undefined : JSON.parse(String(row.value));
    } catch (error) {
      throw this.#unreadable(error);
    }
  }

  /** Writes all of it or nothing. Without a value, the name is forgotten. */
  write(name: string, value?: unknown): void {
    const db = this.#opened;
    try {
      db.exec('CREATE TABLE IF NOT EXISTS kept (name TEXT PRIMARY KEY, value TEXT NOT NULL)');
      if (value === undefined) db.prepare('DELETE FROM kept WHERE name = ?').run(name);
      else db.prepare('INSERT OR REPLACE INTO kept VALUES (?, ?)').run(name, JSON.stringify(value));
    } catch (error) {
      throw new Problem(
        `The record of this run in ${this.file} cannot be written: ${wordsOf(error)}`,
        'Make sure that there is room on the disk, and start the run again. It goes on where it stopped.',
      );
    }
  }

  #unreadable(error: unknown): Problem {
    return new Problem(
      `The record of this run in ${this.file} cannot be read: ${wordsOf(error)}`,
      'Put back the file from a backup, or start a new run in another folder. The logs next to it are still complete.',
    );
  }
}
