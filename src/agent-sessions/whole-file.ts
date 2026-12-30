import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { Problem } from '../messages/index.js';

/**
 * Writes a file so that nobody ever sees half of it, also after a crash. Other programs may be reading
 * it, and Windows does not let us replace it in that moment.
 */
export function writeWhole(file: string, text: string): void {
  writeFileSync(`${file}.new`, text, { mode: 0o600 });
  for (let tries = 1; ; tries++)
    try {
      renameSync(`${file}.new`, file);
      return;
    } catch (error) {
      const { code = '' } = error as NodeJS.ErrnoException;
      // Together about 20 seconds, because on a busy computer others need long for reading too.
      if (tries === 40 || !/^(EPERM|EACCES|EBUSY)$/.test(code)) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25 * tries);
    }
}

export function textOf(file: string): string | undefined {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

export function isJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/** For a file that the program needs after an interruption. */
export const unreadable = (file: string) =>
  new Problem(
    `The file ${file} cannot be read. It says what an interrupted session left behind.`,
    'Make sure that no session of this run is working any more, and that the project is as you want it. Then delete the file.',
  );
