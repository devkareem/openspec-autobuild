// Lets the big test runs of all changes take turns. Each of them keeps a whole computer busy. When several ran at
// the same time, they took four times as long, and tests failed only because of that.
import { randomUUID } from 'node:crypto';
import { readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { HOME } from './config.mjs';

/** In the main folder of the run, so that the programs of all changes share it. */
export const turnFile = () => join(process.env.AUTOBUILD_RUN || resolve('.'), HOME, 'tests.turn');

const ownerOf = (file) => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};

/** Who has the turn shows a sign of life. Without one for this long, its program has ended. */
const isLeft = (file, old) => {
  try {
    return Date.now() - statSync(file).mtimeMs > old;
  } catch {
    return false;
  }
};

/**
 * Does the work when nobody else does theirs.
 * @param {{ say?: (text: string) => void, stopIfAsked?: () => void, waited?: (ms: number) => void,
 *   look?: number, old?: number }} [more] `stopIfAsked` throws when nobody should wait any more
 */
export async function inTurn(
  file,
  work,
  { say = () => {}, stopIfAsked = () => {}, waited = () => {}, look = 3000, old = 180_000 } = {},
) {
  const own = `${process.pid} ${randomUUID()}`;
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const take = async () => {
    if (isLeft(file, old)) rmSync(file, { force: true });
    try {
      writeFileSync(file, own, { flag: 'wx' });
    } catch (error) {
      // Windows says EPERM while a file that was just removed is still open somewhere.
      if (!/^(EEXIST|EPERM|EBUSY|EACCES)$/.test(error.code)) throw error;
      return false;
    }
    // Two can find a turn that was left behind. Only one of them is the owner a moment later.
    await pause(Math.min(look, 100));
    return ownerOf(file) === own;
  };
  const started = Date.now();
  for (let tries = 0; !(await take()); tries++) {
    if (tries === 0) say('waits until the tests of another change are done');
    stopIfAsked();
    await pause(look);
  }
  waited(Date.now() - started);
  const alive = setInterval(() => {
    try {
      const now = new Date();
      utimesSync(file, now, now);
    } catch {
      // It was removed from outside. Then somebody else can start, and nothing breaks.
    }
  }, old / 6);
  try {
    return await work();
  } finally {
    clearInterval(alive);
    if (ownerOf(file) === own) rmSync(file, { force: true, maxRetries: 5, retryDelay: 100 });
  }
}
