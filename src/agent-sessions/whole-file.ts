import { renameSync, writeFileSync } from 'node:fs';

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
