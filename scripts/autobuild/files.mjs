// The files in which a run keeps what it knows. Others read them while they are written.
import {
  existsSync,
  readdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { HOME } from './config.mjs';
import { programs } from './processes.mjs';

export const STATE = join(HOME, 'state.json');
export const PID = join(HOME, 'run.pid');
const EMPTY = { changes: {} };

/** Reads a state, or `other` when it is not there or cannot be read at this moment. */
export function readState(folder = '.', other = structuredClone(EMPTY)) {
  try {
    return JSON.parse(readFileSync(join(folder, STATE), 'utf8'));
  } catch {
    return other;
  }
}

/** Writes a state as a whole, so that a reader never sees half of it. */
export function writeState(state, folder = '.') {
  const file = join(folder, STATE);
  writeFileSync(`${file}.new`, JSON.stringify(state, null, 2));
  for (let left = 20; ; left--) {
    try {
      return renameSync(`${file}.new`, file);
    } catch (error) {
      // Windows refuses this while somebody reads the old one. That takes a moment only.
      if (left === 0) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

/**
 * Removes every link inside of a folder, and nothing that a link leads to. On Windows,
 * "git worktree remove" follows a link to a folder and empties what is behind it.
 */
export function removeLinks(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isSymbolicLink()) unlinkSync(path);
    else if (entry.isDirectory()) removeLinks(path);
  }
}

/** The process id of the run in a folder, or 0. A stranger with the same number does not count. */
export function runningIn(folder, script, list = programs()) {
  const file = join(folder, PID);
  const pid = existsSync(file) ? Number(readFileSync(file, 'utf8')) : 0;
  const found = pid ? list.find((p) => p.pid === pid) : null;
  return found?.command.toLowerCase().includes(resolve(script).toLowerCase()) ? pid : 0;
}
