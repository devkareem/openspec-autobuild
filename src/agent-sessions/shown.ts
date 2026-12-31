// Files that people and other programs read while this program works. On Windows, whoever reads one can keep
// it from being changed. The program itself never needs them, so it goes on then, and shows it later.
import {
  closeSync,
  constants,
  ftruncateSync,
  openSync,
  renameSync,
  rmSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { join } from 'node:path';

/** For people. Writes over the old text, so that whoever follows the file goes on seeing it. */
function overwrite(file: string, text: string): void {
  const fd = openSync(file, constants.O_WRONLY | constants.O_CREAT, 0o600);
  try {
    const bytes = Buffer.from(text);
    for (let done = 0; done < bytes.length;)
      done += writeSync(fd, bytes, done, bytes.length - done, done);
    ftruncateSync(fd, bytes.length);
  } finally {
    closeSync(fd);
  }
}

/**
 * For programs, which must never see half of it. When somebody has it open now, Windows does not allow this.
 * Then the old text stays, because writing over it could be seen by the next one who reads.
 */
function replace(file: string, text: string): void {
  try {
    writeFileSync(`${file}.new`, text, { mode: 0o600 });
    renameSync(`${file}.new`, file);
  } finally {
    rmSync(`${file}.new`, { force: true });
  }
}

const worked = (work: () => void): boolean => {
  try {
    work();
    return true;
  } catch {
    return false;
  }
};

/** False when somebody keeps one of them from being changed now. */
export function show(
  program: { file: string; text: string },
  person: { file: string; text: string },
) {
  const forPrograms = worked(() => {
    replace(program.file, program.text);
  });
  const forPeople = worked(() => {
    overwrite(person.file, person.text);
  });
  return forPrograms && forPeople;
}

/**
 * A file that only grows, such as a log. It stays open while a session works, so nobody can keep the program
 * from adding to it.
 */
export class Growing {
  #fd: number | undefined;

  /**
   * Goes on with the last of these files. When somebody holds that one now, a new one gets the next name, and
   * is added to the list.
   */
  constructor(folder: string, names: string[]) {
    this.#fd = openToAdd(folder, names);
  }

  add(text: string): void {
    // The system gives the number of a closed file to the next one.
    if (this.#fd === undefined) throw new Error('This file is closed.');
    const bytes = Buffer.from(text);
    for (let done = 0; done < bytes.length;) done += writeSync(this.#fd, bytes, done);
  }

  close(): void {
    if (this.#fd !== undefined) closeSync(this.#fd);
    this.#fd = undefined;
  }
}

/** Nobody holds so many files of one session. Then this program may not write there at all. */
const MOST = 20;

function openToAdd(folder: string, names: string[]): number {
  const [first = ''] = names;
  for (;;)
    try {
      return openSync(join(folder, names.at(-1) ?? first), 'a', 0o600);
    } catch (error) {
      const { code = '' } = error as NodeJS.ErrnoException;
      if (names.length >= MOST || !/^(EBUSY|EPERM|EACCES)$/.test(code)) throw error;
      names.push(first.replace(/(\.\w+)$/, `-${names.length + 1}$1`));
    }
}
