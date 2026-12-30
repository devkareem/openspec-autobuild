// Makes sure that a session which may only read has changed nothing. An agent can be kept from its own
// tools for editing, but every command that it runs can write files too. So this compares the project
// before and after, keeps what is different in another place, and makes everything as it was.
//
// A project is one folder of files, and `.git` is one of them. Branches, stashes, an unfinished merge and
// the settings are only files in there, so none of them needs a way of its own, and none can be forgotten.
// Git is only asked what it ignores.
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { isAbsolute, join, relative, sep, toNamespacedPath } from 'node:path';
import { setImmediate as breathe, setTimeout as sleep } from 'node:timers/promises';
import { Problem } from '../messages/index.js';
import { cannotTell, ignoredIn, isSameIndex, projectOf, whatIsLost } from './git.js';
import type { Secrets } from './secrets.js';
import { Contents, Folder, parentOf, shown, type Entry, type Path } from './tree.js';
import { isJson, textOf, unreadable, writeWhole } from './whole-file.js';

/** What was different afterward. */
export interface Difference {
  /** This is as before again, and what it was in the meantime is kept. */
  putBack: string[];
  /** What Git ignores. It is only named and stays as it is. */
  stays: string[];
  /** Folders in which nobody looked. */
  notLookedInto: string[];
}

type Tree = Map<Path, Entry>;

/** The project before a session that may only read, until somebody has compared it. */
interface Before {
  purpose: string;
  project: string;
  entries: [Path, Entry][];
  /** The names of all files in the stores of Git. */
  stored: Path[];
}

/** Larger files are kept as they are, because nobody can search for secrets in them as a whole. */
const LARGE = 256 * 1024 * 1024;
/** So often it looks again when it could put everything back, and something is different all the same. */
const ROUNDS = 20;
/** After so many failures it gives up. A file that somebody else holds gets about 25 seconds. */
const failuresFor = (code: string) => (/^(EBUSY|EPERM|EACCES)$/.test(code) ? 8 : 3);

const nameOf = (path: Path) => path.slice(path.lastIndexOf('/') + 1);
/** What decides about everything else: what Git ignores, and which files it knows. */
const isRule = (path: Path) => /(^|\/)(\.git|\.gitignore)$/.test(path);
const isInGit = (path: Path) => /(^|\/)\.git\//.test(path);

/** If a repository or a submodule keeps its own matters in this folder. A branch can have such a name too. */
const isGitPlace = (path: Path, tree: Tree) =>
  /(^|\/)\.git(\/modules\/.+)?$/.test(path) &&
  !/\/(refs|logs)\//.test(`${path.slice(path.lastIndexOf('.git'))}/`) &&
  tree.get(`${path}/HEAD`)?.kind === 'file';

/**
 * Git names the files in its store by their content and never changes one, and those of Git LFS can be
 * fetched again. There can be very many of them, so only their names are remembered. That is only for the
 * repository of the project itself. One inside of the project can go away as a whole, and has to come back.
 */
const isStore = (path: Path, name: 'objects' | 'lfs', tree: Tree) =>
  path.startsWith('.git/') && nameOf(path) === name && isGitPlace(parentOf(path), tree);

const isSameContent = (a: Entry, b: Entry) => a.kind === b.kind && a.is === b.is;
const isSame = (a?: Entry, b?: Entry) =>
  a === undefined || b === undefined ? a === b : isSameContent(a, b) && a.mode === b.mode;

/** One look at the files of a project. */
class Look {
  readonly tree: Tree = new Map();
  /** The names of all files in the stores of Git. */
  readonly stored = new Set<Path>();
  readonly #project: string;
  readonly #folder: Folder;
  readonly #before: Tree | undefined;
  readonly #contents: Contents | undefined;
  readonly #ignored = new Set<Path>();
  #count = 0;

  /** With what was there before, or with a place to keep the content of all files. */
  constructor(project: string, folder: Folder, more: { before?: Tree; contents?: Contents }) {
    this.#project = project;
    this.#folder = folder;
    this.#before = more.before;
    this.#contents = more.contents;
  }

  async all(): Promise<this> {
    await this.#into('', false, false);
    return this;
  }

  /** Only the rules that were there before. Git is not asked, because they decide what it says. */
  async rules(roots: readonly Path[]): Promise<this> {
    for (const path of roots) await this.#one(path, false, false);
    return this;
  }

  async #into(folder: Path, inGit: boolean, isNew: boolean): Promise<void> {
    const names = this.#trying(folder, () => this.#folder.names(folder));
    const inside = (name: Path) => (folder ? `${folder}/${name}` : name);
    // A new one is asked too. What it does not ignore goes away, and with it everything that it says.
    if (!inGit && names.includes('.git')) await this.#askGit(folder);
    for (const name of names) await this.#one(inside(name), inGit, isNew);
  }

  async #one(path: Path, inGit: boolean, isNew: boolean): Promise<void> {
    if (++this.#count % 100 === 0) await breathe();
    const was = this.#before?.get(path);
    const isIgnored = was ? was.ignored === true : this.#isIgnored(path, inGit, isNew);
    const entry = isIgnored ? this.#named(path) : this.#described(path);
    if (!entry) return;
    this.tree.set(path, entry);
    if (entry.kind !== 'folder' || isIgnored) return;
    if (isStore(path, 'objects', this.tree))
      for (const file of this.#folder.filesIn(path)) this.stored.add(file);
    // What stands in the place of a file has to go as a whole, whatever Git says about it.
    else await this.#into(path, inGit || nameOf(path) === '.git', isNew || isOther(was));
  }

  /** What was there before keeps its part. This is only for what is new. */
  #isIgnored(path: Path, inGit: boolean, isNew: boolean): boolean {
    if (inGit) return isStore(path, 'lfs', this.tree);
    // A rule that ignores itself would hide everything next to it.
    return !isNew && !isRule(path) && this.#ignored.has(path);
  }

  async #askGit(repository: Path): Promise<void> {
    try {
      const names = await ignoredIn(join(this.#project, shown(repository)));
      for (const name of names) this.#ignored.add(repository ? `${repository}/${name}` : name);
    } catch (error) {
      // A broken one inside of the project ignores nothing, so all of it is looked at.
      if (repository === '') throw error;
    }
  }

  #described(path: Path): Entry | undefined {
    return this.#trying(path, () => this.#folder.describe(path, this.#contents));
  }

  /** A folder is only named. Of a file, also a change is noticed, unless another program holds it. */
  #named(path: Path): Entry | undefined {
    let entry: Entry | undefined;
    try {
      entry = this.#folder.describe(path);
    } catch {
      entry = { kind: 'file', mode: 0, is: 'cannot be read' };
    }
    return entry && { ...entry, ignored: true };
  }

  /** A session can have closed a file or a folder. Before a session, nothing is changed for a look. */
  #trying<Value>(path: Path, work: () => Value): Value {
    try {
      return work();
    } catch (error) {
      const { code = '' } = error as NodeJS.ErrnoException;
      if (!this.#before || !/^(EACCES|EPERM)$/.test(code)) throw error;
      this.#folder.open(path);
      return work();
    }
  }
}

const isOther = (was: Entry | undefined) => was !== undefined && was.kind !== 'folder';

interface Change {
  path: Path;
  was: Entry | undefined;
  now: Entry | undefined;
}

/** What has to be put back, and what stays because Git ignores it. */
function compare(before: Tree, now: Tree): { changes: Change[]; stays: Path[] } {
  const holdsIgnored = new Set<Path>();
  for (const [path, { ignored }] of now)
    if (ignored) for (let at = parentOf(path); at; at = parentOf(at)) holdsIgnored.add(at);
  const changes: Change[] = [];
  const stays: Path[] = [];
  for (const path of new Set([...before.keys(), ...now.keys()])) {
    const change: Change = { path, was: before.get(path), now: now.get(path) };
    if (isSame(change.was, change.now)) continue;
    // Nobody but its own program can make something like a socket again.
    if (change.was?.ignored || change.now?.ignored || change.was?.kind === 'other')
      stays.push(path);
    // A new folder around something that stays has to stay too.
    else if (change.was || change.now?.kind !== 'folder' || !holdsIgnored.has(path))
      changes.push(change);
  }
  return { changes, stays };
}

/** The names of what changed, without the folders around it. */
function namesOf(all: ReadonlyMap<Path, boolean>): string[] {
  const around = new Set<Path>();
  for (const path of all.keys())
    for (let at = parentOf(path); at && !around.has(at); at = parentOf(at)) around.add(at);
  return [...all]
    .filter(([path]) => !around.has(path))
    .map(([path, isFolder]) => shown(path) + (isFolder ? '/' : ''))
    .sort();
}

/** If the first folder is the second one or in it, whatever names and links lead there. */
function isIn(folder: string, other: string): boolean {
  const way = relative(other, realpathSync.native(folder));
  return way !== '..' && !way.startsWith(`..${sep}`) && !isAbsolute(way);
}

/** The state of a project before a session. It is on the disk, so that it is also there after a crash. */
export class Picture {
  readonly #run: string;
  readonly #file: string;
  readonly #contents: Contents;

  constructor(run: string) {
    this.#run = run;
    this.#file = join(run, 'before.json');
    this.#contents = new Contents(join(run, 'before.content'));
  }

  /** What the session was for, if nobody has compared its project yet. */
  get purpose(): string | undefined {
    return this.#read()?.purpose;
  }

  #read(): Before | undefined {
    const text = textOf(this.#file);
    if (text === undefined) return undefined;
    if (!isJson(text)) throw unreadable(this.#file);
    return JSON.parse(text) as Before;
  }

  async take(folder: string, purpose: string): Promise<void> {
    const project = await projectOf(folder);
    if (isIn(this.#run, project))
      throw new Problem(
        `The record of this run in ${this.#run} is inside of the project, where a session that may only read would seem to change it.`,
        'Choose a folder outside of the project for the run.',
      );
    try {
      this.#contents.open();
      const { tree, stored } = await new Look(project, new Folder(project), {
        contents: this.#contents,
      }).all();
      const before: Before = { purpose, project, entries: [...tree], stored: [...stored] };
      writeWhole(this.#file, JSON.stringify(before));
    } catch (error) {
      throw error instanceof Problem ? error : cannotTell(project, error);
    } finally {
      this.#contents.close();
    }
  }

  /**
   * Makes the project as it was, and keeps what was different in the folder `aside`, without secrets. The
   * picture stays until that is done.
   */
  async compare(aside: string, secrets: Pick<Secrets, 'cleanBytes'>): Promise<Difference> {
    const before = this.#read();
    if (!before) throw new Error('There is no picture to compare with.');
    const without = `If you do not need this any more, delete ${this.#file}, and start the run again.`;
    const { project } = before;
    if (!statSync(project, { throwIfNoEntry: false })?.isDirectory())
      throw new Problem(
        `A session that may only read was interrupted, and its project ${project} is not there any more, so nobody can tell if it changed something.`,
        `Put the project back to this place. ${without}`,
      );
    const work = new PuttingBack(before, this.#contents, new Aside(aside, secrets), this.#run);
    const difference = await work.done(without);
    // In this order, because without the first one the second one means nothing.
    rmSync(this.#file, { force: true });
    this.#contents.remove();
    return difference;
  }
}

/** Where the versions of a session are kept. */
class Aside {
  readonly #folder: string;
  readonly #secrets: Pick<Secrets, 'cleanBytes'>;

  constructor(folder: string, secrets: Pick<Secrets, 'cleanBytes'>) {
    this.#folder = folder;
    this.#secrets = secrets;
  }

  get folder(): string {
    return this.#folder;
  }

  /** Writes a file in there. The names can hold secrets too. */
  keep(path: Path, size: number, read: (onPiece: (piece: Buffer) => void) => void): void {
    // With its own name, Git would take the folder for a repository.
    const name = path.replace(/^\.git(?=\/|$)/, 'of-git');
    const cleaned = this.#secrets.cleanBytes(Buffer.from(name, 'latin1'));
    const fd = this.#open(cleaned.toString('latin1'));
    const write = (piece: Buffer) => {
      for (let done = 0; done < piece.length;)
        done += writeSync(fd, piece, done, piece.length - done);
    };
    try {
      if (size > LARGE) read(write);
      else {
        const all: Buffer[] = [];
        read((piece) => all.push(Buffer.from(piece)));
        write(this.#secrets.cleanBytes(Buffer.concat(all)));
      }
    } finally {
      closeSync(fd);
    }
  }

  /** A name can be taken already, such as when a file is changed again in the meantime. */
  #open(path: Path): number {
    for (let tries = 1; ; tries++) {
      const parts = [...(tries === 1 ? [] : [`again-${tries}`]), ...path.split('/')].join(sep);
      const root = Buffer.from(toNamespacedPath(this.#folder) + sep);
      const file = Buffer.concat([root, Buffer.from(parts, 'latin1')]);
      const folder = file.subarray(0, file.lastIndexOf(sep));
      try {
        mkdirSync(folder, { recursive: true, mode: 0o700 });
        return openSync(file, 'wx', 0o600);
      } catch (error) {
        const { code = '' } = error as NodeJS.ErrnoException;
        if (tries === 100 || !/^(EEXIST|ENOTDIR|EISDIR)$/.test(code)) throw error;
      }
    }
  }
}

/** Looks and puts back until a look finds nothing different any more. */
class PuttingBack {
  readonly #project: string;
  readonly #before: Tree;
  readonly #stored: readonly Path[];
  readonly #contents: Contents;
  readonly #aside: Aside;
  readonly #run: string;
  readonly #folder: Folder;
  /** Everything that was different, and if it is a folder. */
  readonly #changed = new Map<Path, boolean>();
  /** What is still different, and the first thing that did not work in this round. */
  #open: Change[] = [];
  #error: unknown;

  constructor(before: Before, contents: Contents, aside: Aside, run: string) {
    this.#project = before.project;
    this.#before = new Map(before.entries);
    this.#stored = before.stored;
    this.#contents = contents;
    this.#aside = aside;
    this.#run = run;
    this.#folder = new Folder(before.project);
  }

  async done(without: string): Promise<Difference> {
    let failures = 0;
    for (let round = 0; round < ROUNDS; round++) {
      this.#error = undefined;
      try {
        const difference = await this.#round();
        if (difference) return difference;
      } catch (error) {
        if (error instanceof Problem) throw new Problem(error.message, `${error.next} ${without}`);
        this.#error ??= error;
      }
      if (this.#error === undefined) continue;
      const { code = '' } = this.#error as NodeJS.ErrnoException;
      if (++failures === failuresFor(code)) break;
      await sleep(100 * 2 ** failures);
    }
    const names = namesOf(new Map(this.#open.map(({ path }) => [path, false])));
    const what = names.length
      ? `A session that may only read changed ${this.#project}, and this could not be put back: ${names.join(', ')}.`
      : `Nobody can tell if a session that may only read changed ${this.#project}.`;
    const kept = this.#changed.size ? ` What the session wrote is in ${this.#aside.folder}.` : '';
    throw new Problem(
      `${what} ${this.#error instanceof Error ? this.#error.message : ''}`.trim(),
      `Look at the project with "git status". When no other program uses these files, start the run again.${kept} ${without}`,
    );
  }

  /** Puts back what is different. Gives the result when nothing was. */
  async #round(): Promise<Difference | undefined> {
    // The rules come first, because Git would say something else with the ones of the session.
    const roots = [...this.#before.keys()].filter(
      (path) => isRule(path) && !isInGit(path) && this.#folder.isInside(path),
    );
    const isOfRules = (path: Path) =>
      roots.some((root) => path === root || path.startsWith(`${root}/`));
    const rules = new Map([...this.#before].filter(([path]) => isOfRules(path)));
    const look = () => new Look(this.#project, this.#folder, { before: this.#before });
    const first = await look().rules(roots);
    const rulesChanged = compare(rules, first.tree).changes;
    if (rulesChanged.length) {
      await this.#putBack(rulesChanged);
      return undefined;
    }
    // Without the files that it needs, Git could not answer.
    await this.#checkStores(first.stored);
    const { tree } = await look().all();
    const { changes, stays } = compare(this.#before, tree);
    if (changes.length) {
      await this.#putBack(changes);
      return undefined;
    }
    if (this.#changed.size) mkdirSync(this.#aside.folder, { recursive: true, mode: 0o700 });
    const isFolder = (path: Path) => (tree.get(path) ?? this.#before.get(path))?.kind === 'folder';
    const all = [...this.#before, ...tree];
    const hidden = all.filter(
      ([, { kind, ignored, toFolder }]) => toFolder ?? (ignored && kind === 'folder'),
    );
    return {
      putBack: namesOf(this.#changed),
      stays: namesOf(new Map(stays.map((path) => [path, isFolder(path)]))),
      notLookedInto: [...new Set(hidden.map(([path]) => shown(path)))].sort(),
    };
  }

  async #putBack(changes: Change[]): Promise<void> {
    this.#open = changes;
    changes.sort((a, b) => (a.path < b.path ? -1 : 1));
    const indexes = changes.filter(({ path, was, now }) => {
      const isIndex = nameOf(path) === 'index' && isGitPlace(parentOf(path), this.#before);
      return isIndex && was?.kind === 'file' && now?.kind === 'file';
    });
    const versions = indexes.map((change, i) => this.#versionOf(change, i));
    for (const { path, was, now } of changes)
      if (!indexes.some((index) => index.path === path))
        this.#changed.set(path, (now ?? was)?.kind === 'folder');

    // What is inside comes before the folder around it, and for making them it is the other way around.
    for (const change of changes.toReversed())
      this.#trying(change, () => {
        this.#takeAway(change, !indexes.includes(change));
      });
    for (const change of changes)
      this.#trying(change, () => {
        this.#bringBack(change);
      });
    for (const { path, was } of changes.toReversed())
      if (was?.kind === 'file' || was?.kind === 'folder')
        this.#trying({ path }, () => {
          this.#folder.setMode(path, was.mode);
          // Git trusts the time of its index. All other files get a new one, so that tools notice them.
          if (was.kind === 'file' && isInGit(path)) this.#folder.setTime(path, was.time ?? 0);
        });

    for (const [i, { path }] of indexes.entries()) {
      const version = versions[i] ?? '';
      const place = join(this.#project, shown(parentOf(path)));
      if (!(await isSameIndex(place, version, join(place, 'index')))) {
        this.#changed.set(path, false);
        const bytes = readFileSync(version);
        this.#aside.keep(path, bytes.length, (onPiece) => {
          onPiece(bytes);
        });
      }
      rmSync(version, { force: true });
    }
  }

  /** Only Git can compare two of them, so the one of the session has to stay until the rest is as before. */
  #versionOf({ path }: Change, number: number): string {
    const file = join(this.#run, `before.index-${number}`);
    writeFileSync(file, readFileSync(this.#folder.at(path)), { mode: 0o600 });
    return file;
  }

  #trying({ path }: Pick<Change, 'path'>, work: () => void): void {
    try {
      work();
    } catch (error) {
      // The others are put back all the same, and the next round tries this one again.
      const why = error instanceof Error ? error.message : String(error);
      const { code } = error as NodeJS.ErrnoException;
      this.#error ??= Object.assign(new Error(`${shown(path)}: ${why}`), { code });
    }
  }

  /** Nothing goes away without a copy: of what was there before, and of what is there now. */
  #takeAway({ path, was, now }: Change, isKept: boolean): void {
    if (!now || (was && isSameContent(was, now))) return;
    if (was?.kind === 'file') this.#contents.check(was);
    if (isKept && now.kind === 'file')
      this.#aside.keep(path, now.size ?? 0, (onPiece) => {
        this.#folder.read(path, onPiece);
      });
    if (now.kind === 'link')
      this.#aside.keep(path, 0, (onPiece) => {
        onPiece(Buffer.from(now.is, 'latin1'));
      });
    this.#folder.remove(path, now);
  }

  #bringBack({ path, was, now }: Change): void {
    if (was && !(now && isSameContent(was, now))) this.#folder.make(path, was, this.#contents);
  }

  /** Files of a store can only go away when somebody cleans it up. That is well as long as nothing is missing. */
  async #checkStores(stored: ReadonlySet<Path>): Promise<void> {
    const gone = this.#stored.filter((path) => !stored.has(path));
    const places = new Set(gone.map((path) => path.slice(0, path.lastIndexOf('/objects/'))));
    for (const place of places) {
      const lost = await whatIsLost(join(this.#project, shown(place)));
      if (lost === undefined) continue;
      throw new Problem(
        `A session that may only read has removed something from the repository in ${this.#project} for good: ${lost}`,
        'Get it from a backup or from another copy of the repository, for example with "git fetch".',
      );
    }
  }
}
