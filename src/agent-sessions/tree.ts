// The files inside of one folder, as the system has them, and a way to make one as it was.
//
// Nothing here knows what a file is for. A link is only a link: nobody looks, writes or deletes behind
// it, so nothing outside of the folder can be reached.
import { createHash } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readlinkSync,
  readSync,
  renameSync,
  rmdirSync,
  rmSync,
  statfsSync,
  statSync,
  symlinkSync,
  unlinkSync,
  utimesSync,
  writeSync,
  type Stats,
} from 'node:fs';
import { dirname, sep, toNamespacedPath } from 'node:path';
import { linksInWindows, type LinkType } from './windows.js';

const windows = process.platform === 'win32';
const linux = process.platform === 'linux';

/**
 * A path inside of the folder, with "/" between its parts. Each letter is one byte of the name, because
 * outside of Windows a name can hold any bytes, and nothing may get lost.
 */
export type Path = string;

/** As a person reads it. */
export const shown = (path: Path): string => Buffer.from(path, 'latin1').toString();
/** The folder that it is in. Empty for the folder itself. */
export const parentOf = (path: Path): Path => path.slice(0, Math.max(0, path.lastIndexOf('/')));

export interface Entry {
  kind: 'file' | 'folder' | 'link' | 'other';
  /** The rights. Zero where they mean nothing. */
  mode: number;
  /** The fingerprint of a file, or the place that a link names. */
  is: string;
  /** Only its name is known. Its content is kept nowhere, so nobody may ever change or remove it. */
  named?: true;
  /** Nobody could read it, so nobody knows its content or its rights. That is never a difference. */
  unread?: true;
  /** A link to a folder. */
  toFolder?: true;
  /** What kind of link it is, on Windows. Where it leads does not tell that. */
  type?: LinkType;
  /** Where its content is kept. */
  at?: number;
  size?: number;
  /** When it was changed, in milliseconds since 1970. */
  time?: number;
}

const codeOf = (error: unknown) => (error as NodeJS.ErrnoException).code ?? '';

/** One for all files, because most are small, and a new one for each takes longer than reading. */
const space = Buffer.allocUnsafe(1 << 20);

/**
 * Passes on the content of a file piece by piece, because it can be larger than the memory. A piece is only
 * valid until the next one.
 */
function pieces(
  file: Buffer | string,
  onPiece: (piece: Buffer) => void,
  from = 0,
  size = Infinity,
) {
  const fd = openSync(file, 'r');
  try {
    for (let at = 0; at < size;) {
      const count = readSync(fd, space, 0, Math.min(space.length, size - at), from + at);
      if (count === 0) break;
      onPiece(space.subarray(0, count));
      at += count;
    }
  } finally {
    closeSync(fd);
  }
}

/** So much stays free on the disk, because a full one harms other programs too. */
const FREE = 1024 ** 3;
/** After so much it looks again how much is free. */
const PORTION = 64 * 1024 ** 2;

/** Keeps the content of many files in one. */
export class Contents {
  readonly #file: string;
  #fd: number | undefined;
  #end = 0;
  #portion = 0;

  constructor(file: string) {
    this.#file = file;
  }

  /** Begins anew. */
  open(): void {
    this.#fd = openSync(this.#file, 'w', 0o600);
    this.#end = 0;
    this.#portion = 0;
  }

  /** How many bytes are free on this disk. */
  free(): number {
    const { bavail, bsize } = statfsSync(dirname(this.#file));
    return bavail * bsize;
  }

  close(): void {
    if (this.#fd !== undefined) closeSync(this.#fd);
    this.#fd = undefined;
  }

  get end(): number {
    return this.#end;
  }

  add(piece: Buffer): void {
    if (this.#fd === undefined) throw new Error('Nothing can be kept now.');
    this.#portion += piece.length;
    if (this.#portion > PORTION) {
      this.#portion = 0;
      if (this.free() < FREE)
        throw Object.assign(
          new Error('A copy of all its files would leave less than 1 GB free on the disk.'),
          { code: 'ENOSPC' },
        );
    }
    for (let done = 0; done < piece.length;)
      done += writeSync(this.#fd, piece, done, piece.length - done);
    this.#end += piece.length;
  }

  read({ at = 0, size = 0 }: Entry, onPiece: (piece: Buffer) => void): void {
    pieces(this.#file, onPiece, at, size);
  }

  /** Nothing goes away before it is certain that its content of before is here. */
  check(entry: Entry): void {
    const hash = createHash('sha256');
    this.read(entry, (piece) => hash.update(piece));
    if (hash.digest('hex') !== entry.is) throw new Error('What was kept of it is not complete.');
  }

  remove(): void {
    rmSync(this.#file, { force: true });
  }
}

/** Windows and macOS take names for the same that only differ in their case. */
export const fold = (path: Path): string =>
  linux ? path : Buffer.from(shown(path).toLowerCase()).toString('latin1');

export class Folder {
  /** The folder itself, and the beginning of every path in it. */
  readonly #self: Buffer;
  readonly #start: Buffer;
  readonly #id: string | undefined;
  /**
   * The fingerprints of this program's earlier looks, by everything that changes when a file is written. A
   * session could give a file its old time again, so begin with a new object after it.
   */
  readonly #seen = new Map<Path, { stamp: string; is: string }>();

  /**
   * A full path without a link in it. With the `id` of an earlier look, it has to be that same folder still.
   * Then a session has ended, so what it has closed may be opened for a look.
   */
  constructor(path: string, id?: string) {
    // With this form, Windows takes names of every length. At the top of a drive, the path ends with a sign.
    const full = toNamespacedPath(path);
    this.#self = Buffer.from(full);
    this.#start = Buffer.from(/[\\/]$/.test(full) ? full : full + sep);
    this.#id = id;
  }

  /** What the system knows the folder by, whatever its name is. */
  get id(): string {
    return String(lstatSync(this.#self, { bigint: true }).ino);
  }

  /** If this is a real folder, and still the same one. Some file systems know no numbers, so both are asked. */
  get isHere(): boolean {
    const about = lstatSync(this.#self, { bigint: true, throwIfNoEntry: false });
    return about?.isDirectory() === true && (this.#id ?? String(about.ino)) === String(about.ino);
  }

  /** The full path for the system. */
  at(path: Path): Buffer {
    if (path === '') return this.#self;
    const inside = windows ? path.replaceAll('/', '\\') : path;
    return Buffer.concat([this.#start, Buffer.from(inside, 'latin1')]);
  }

  #about(path: Path): Stats | undefined {
    try {
      return lstatSync(this.at(path));
    } catch (error) {
      if (/^(ENOENT|ENOTDIR)$/.test(codeOf(error))) return undefined;
      throw error;
    }
  }

  /** If every folder above it is a real one. Whatever is behind a link is not in this folder. */
  isInside(path: Path): boolean {
    if (!this.isHere) return false;
    for (let parent = parentOf(path); parent; parent = parentOf(parent))
      if (!this.#opening(parent, () => this.#about(parent))?.isDirectory()) return false;
    return true;
  }

  names(folder: Path): Path[] {
    return this.#opening(folder, () => readdirSync(this.at(folder), { encoding: 'buffer' }))
      .map((name) => name.toString('latin1'))
      .sort();
  }

  /** A session can have closed something. Its rights are put back later. */
  #opening<Value>(path: Path, work: () => Value): Value {
    try {
      return work();
    } catch (error) {
      if (this.#id === undefined || !/^(EACCES|EPERM)$/.test(codeOf(error))) throw error;
      const above = path.split('/').map((_, i, parts) => parts.slice(0, i + 1).join('/'));
      for (const one of ['', ...above]) this.#open(one);
      return work();
    }
  }

  #open(path: Path): void {
    const about = this.#about(path);
    if (!about || about.isSymbolicLink()) return;
    const needed = about.isDirectory() ? 0o700 : 0o600;
    if ((about.mode & needed) !== needed) chmodSync(this.at(path), (about.mode & 0o7777) | needed);
  }

  /** What is there, with the fingerprint of its content. With `contents`, that is also kept. */
  describe(path: Path, contents?: Contents): Entry | undefined {
    return this.#opening(path, () => this.#described(path, contents));
  }

  /** The same for something that is only known by its name. Not even its rights are changed for a look. */
  name(path: Path): Entry | undefined {
    try {
      const entry = this.#described(path);
      return entry && { ...entry, named: true };
    } catch {
      // Another program can hold such a file, for example a database.
      return { kind: 'file', mode: 0, is: '', named: true, unread: true };
    }
  }

  /** Asks Windows for the kind of each link, because everything else that Node can see is only a guess. */
  async askForLinks(entries: Iterable<[Path, Entry]>): Promise<void> {
    if (!windows) return;
    const links = [...entries].filter(([, { kind, named }]) => kind === 'link' && !named);
    if (links.length === 0) return;
    const types = await linksInWindows(links.map(([path]) => this.at(path).toString()));
    for (const [i, [, entry]] of links.entries()) {
      const type = types[i];
      if (type) entry.type = type;
    }
  }

  #described(path: Path, contents?: Contents): Entry | undefined {
    const about = this.#about(path);
    if (!about) return undefined;
    const mode = about.mode & 0o7777;
    if (about.isSymbolicLink()) {
      const is = readlinkSync(this.at(path), { encoding: 'buffer' }).toString('latin1');
      return {
        kind: 'link',
        mode: 0,
        is,
        ...(this.#leadsToFolder(path) ? { toFolder: true } : {}),
      };
    }
    if (about.isDirectory()) return { kind: 'folder', mode, is: '' };
    if (!about.isFile()) return { kind: 'other', mode: 0, is: '' };
    const { dev, ino, size, mtimeMs, ctimeMs } = about;
    const stamp = [dev, ino, size, mtimeMs, ctimeMs].join(' ');
    const seen = this.#seen.get(path);
    if (!contents && seen?.stamp === stamp) return { kind: 'file', mode, is: seen.is, size };
    const hash = createHash('sha256');
    const at = contents?.end;
    pieces(this.at(path), (piece) => {
      hash.update(piece);
      contents?.add(piece);
    });
    const is = hash.digest('hex');
    this.#seen.set(path, { stamp, is });
    if (at === undefined || !contents) return { kind: 'file', mode, is, size };
    return { kind: 'file', mode, is, at, size: contents.end - at, time: mtimeMs };
  }

  #leadsToFolder(path: Path): boolean {
    try {
      return statSync(this.at(path)).isDirectory();
    } catch {
      return false;
    }
  }

  read(path: Path, onPiece: (piece: Buffer) => void): void {
    pieces(this.at(path), onPiece);
  }

  #mustBeInside(path: Path): void {
    if (!this.isInside(path)) throw new Error(`${shown(path)} is behind a link or not there.`);
  }

  /** Before each change. The folder above can have been closed, and is put back like everything else. */
  #prepare(path: Path): void {
    this.#mustBeInside(path);
    const parent = parentOf(path);
    const mode = this.#about(parent)?.mode ?? 0;
    if (!windows && (mode & 0o300) !== 0o300) chmodSync(this.at(parent), (mode & 0o7777) | 0o300);
  }

  /** Removes one entry. A folder only goes when nothing is in it any more. */
  remove(path: Path, { kind }: Entry): void {
    this.#prepare(path);
    if (kind !== 'folder') {
      unlinkSync(this.at(path));
      return;
    }
    try {
      rmdirSync(this.at(path));
    } catch (error) {
      if (!/^(ENOTEMPTY|EEXIST)$/.test(codeOf(error))) throw error;
    }
  }

  /** Makes an entry as it was, where nothing is now. */
  make(path: Path, entry: Entry, contents: Contents): void {
    this.#prepare(path);
    if (entry.kind === 'folder') this.#makeFolder(path);
    else if (entry.kind === 'link') this.#makeLink(path, entry);
    else if (entry.kind === 'file') {
      const fd = openSync(this.at(path), 'wx', 0o600);
      try {
        contents.read(entry, (piece) => {
          for (let done = 0; done < piece.length;)
            done += writeSync(fd, piece, done, piece.length - done);
        });
      } finally {
        closeSync(fd);
      }
    }
  }

  #makeFolder(path: Path): void {
    try {
      mkdirSync(this.at(path));
    } catch (error) {
      if (codeOf(error) !== 'EEXIST') throw error;
      // Windows and macOS take "Src" and "src" for the same. Then only the name has to change.
      const parent = parentOf(path);
      const now = this.names(parent)
        .map((name) => (parent ? `${parent}/${name}` : name))
        .find((name) => name !== path && fold(name) === fold(path));
      if (now !== undefined) renameSync(this.at(now), this.at(path));
    }
  }

  #makeLink(path: Path, { is, type }: Entry): void {
    if (!windows) symlinkSync(Buffer.from(is, 'latin1'), this.at(path));
    else if (type) symlinkSync(shown(is), this.at(path).toString(), type);
    else throw new Error('Nobody knows what kind of link this was.');
  }

  setMode(path: Path, mode: number): void {
    this.#mustBeInside(path);
    chmodSync(this.at(path), mode);
  }

  /** Never later than it was. */
  setTime(path: Path, time: number): void {
    const seconds = Math.floor(time) / 1000;
    utimesSync(this.at(path), seconds, seconds);
  }
}
