import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { Problem } from '../messages/index.js';

const windows = process.platform === 'win32';

/**
 * Windows refuses a file for a moment while another program works with it: to whoever wants to replace it
 * while it is read, and now and then also to whoever wants to read it while it is replaced. On other systems,
 * a refusal does not pass by itself.
 */
function patiently<Value>(work: () => Value): Value {
  for (let tries = 1; ; tries++)
    try {
      return work();
    } catch (error) {
      const { code = '' } = error as NodeJS.ErrnoException;
      // Together about 20 seconds, because on a busy computer others need long too.
      if (!windows || tries === 40 || !/^(EPERM|EACCES|EBUSY)$/.test(code)) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25 * tries);
    }
}

/** Writes a file so that nobody ever sees half of it, also after a crash. Only the person may read it. */
export function writeWhole(file: string, text: string, mode = 0o600): void {
  writeFileSync(`${file}.new`, text, { mode });
  patiently(() => {
    renameSync(`${file}.new`, file);
  });
}

/** Undefined when it is not there. */
export function textOf(file: string): string | undefined {
  try {
    return patiently(() => readFileSync(file, 'utf8'));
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
