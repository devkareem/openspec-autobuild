// Makes sure that a session which may only read has changed nothing. An agent can be kept from its own
// tools for editing, but every command that it runs can write files too. So this compares the project
// before and after, keeps what is different in another place, and makes everything as it was.
//
// A project is one folder of files, and `.git` is one of them. Branches, stashes, an unfinished merge and
// the settings are only files in there, so none of them needs a way of its own, and none can be forgotten.
//
// Only what was there before the session decides what may happen here. A session can have left anything
// behind, so nothing is concluded from that. And what happens is written down before it happens.
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  realpathSync,
  rmSync,
  writeSync,
} from 'node:fs';
import { isAbsolute, join, relative, sep, toNamespacedPath } from 'node:path';
import { setImmediate as breathe, setTimeout as sleep } from 'node:timers/promises';
import { Problem } from '../messages/index.js';
import { cannotTell, ignoredIn, isSameIndex, projectOf, whatIsLost } from './git.js';
import type { Secrets } from './secrets.js';
import { Contents, fold, Folder, parentOf, shown, type Entry, type Path } from './tree.js';
import { isJson, textOf, unreadable, writeWhole } from './whole-file.js';

/** What was different afterward, apart from what was put back. */
export interface Rest {
  /** What is only known by its name, such as files that Git ignores. It stays as it is. */
  stays: string[];
  /** Folders in which nobody looked. */
  notLookedInto: string[];
}

/** What was put back, or is being put back. */
export interface Told {
  /** The name of the folder that has the versions of the session. */
  folder: string;
  what: string[];
}

type Tree = Map<Path, Entry>;

/** The project before a session that may only read, until somebody has compared it. */
interface Before {
  purpose: string;
  project: string;
  /** What the system knows the folder by. A session can have put another one in its place. */
  id: string;
  entries: [Path, Entry][];
  /** The stores of Git, each with the names of all files in it. */
  stores: [Path, Path[]][];
}

/** What is put back, and if it is a folder. */
interface Putting {
  folder: string;
  changed: [Path, boolean][];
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
  tree.has(`${path}/HEAD`);

/**
 * Of these, only the names are known. Git names the files in its store by their content and never changes
 * one, and those of Git LFS can be fetched again. There can be very many of both. That is only for the
 * repository of the project itself: one inside of the project can go away as a whole, and has to come back.
 * A lock is only there while some Git works, and must not come back.
 */
const isNamedInGit = (path: Path, tree: Tree) =>
  path.endsWith('.lock') ||
  (path.startsWith('.git/') &&
    /^(objects|lfs)$/.test(nameOf(path)) &&
    isGitPlace(parentOf(path), tree));

const isSameContent = (a: Entry, b: Entry) => a.kind === b.kind && a.is === b.is;
const isSame = (a?: Entry, b?: Entry) =>
  a === undefined || b === undefined ? a === b : isSameContent(a, b) && a.mode === b.mode;

/** One look at the files of a project. */
class Look {
  readonly tree: Tree = new Map();
  /** The stores of Git, each with the names of all files in it. Only for a look before a session. */
  readonly stores = new Map<Path, Path[]>();
  readonly #project: string;
  readonly #folder: Folder;
  readonly #contents: Contents | undefined;
  readonly #before: Tree | undefined;
  /** What was only known by its name before. */
  readonly #named: ReadonlySet<string>;
  readonly #ignored = new Set<Path>();
  #count = 0;

  /** With what was there before, or with a place to keep the content of all files. */
  constructor(project: string, folder: Folder, more: { before?: Tree; contents?: Contents }) {
    this.#project = project;
    this.#folder = folder;
    this.#before = more.before;
    this.#contents = more.contents;
    const named = [...(more.before ?? [])].filter(([, entry]) => entry.named);
    this.#named = new Set(named.map(([path]) => fold(path)));
  }

  async all(): Promise<this> {
    const self = this.#folder.describe('');
    if (self) this.tree.set('', self);
    await this.#into('', false, false);
    return this;
  }

  /** Only the rules that were there before. Git is not asked, because they decide what it says. */
  async rules(roots: readonly Path[]): Promise<this> {
    for (const path of roots) await this.#one(path, false, false);
    return this;
  }

  async #into(folder: Path, inGit: boolean, isNew: boolean): Promise<void> {
    const names = this.#folder.names(folder);
    // A new one is asked too. What it does not ignore goes away, and with it everything that it says.
    if (!inGit && names.includes('.git')) await this.#askGit(folder);
    for (const name of names) await this.#one(folder ? `${folder}/${name}` : name, inGit, isNew);
  }

  async #one(path: Path, inGit: boolean, isNew: boolean): Promise<void> {
    if (++this.#count % 100 === 0) await breathe();
    const isNamed = this.#isNamed(path, inGit, isNew);
    const entry = isNamed ? this.#folder.name(path) : this.#folder.describe(path, this.#contents);
    if (!entry) return;
    this.tree.set(path, entry);
    if (entry.kind !== 'folder') return;
    if (isNamed) {
      if (!this.#before && inGit && nameOf(path) === 'objects')
        this.stores.set(path, this.#folder.filesIn(path));
      return;
    }
    // What stands in the place of a file has to go as a whole, whatever Git says about it.
    const was = this.#before?.get(path);
    const isInPlace = was !== undefined && was.kind !== 'folder';
    await this.#into(path, inGit || nameOf(path) === '.git', isNew || isInPlace);
  }

  #isNamed(path: Path, inGit: boolean, isNew: boolean): boolean {
    if (this.#before) {
      // What was there before keeps its part, whatever the session did, also under a name in another case.
      const was = this.#before.get(path);
      if (was) return was.named === true;
      if (this.#named.has(fold(path))) return true;
      if (inGit || isNew) return false;
    } else if (inGit) return isNamedInGit(path, this.tree);
    // A rule that ignores itself would hide everything next to it.
    return !isRule(path) && this.#ignored.has(path);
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
}

interface Change {
  path: Path;
  was: Entry | undefined;
  now: Entry | undefined;
}

/** What has to be put back, and what stays because nobody has a copy of it. */
function compare(before: Tree, now: Tree): { changes: Change[]; stays: Path[] } {
  const holdsNamed = new Set<Path>();
  for (const [path, { named }] of now)
    if (named) for (let at = parentOf(path); at; at = parentOf(at)) holdsNamed.add(at);
  const changes: Change[] = [];
  const stays: Path[] = [];
  for (const path of new Set([...before.keys(), ...now.keys()])) {
    const change: Change = { path, was: before.get(path), now: now.get(path) };
    const { was, now: is } = change;
    if (isSame(was, is)) continue;
    // Rights can be put back without a copy.
    if (was && is && isSameContent(was, is)) changes.push(change);
    // Nobody but its own program can make something like a socket again.
    else if (was?.named || is?.named || was?.kind === 'other') stays.push(path);
    // A new folder around something that stays has to stay too.
    else if (was || is?.kind !== 'folder' || !holdsNamed.has(path)) changes.push(change);
  }
  return { changes, stays };
}

/**
 * If it is taken away and made anew, and does not only get its rights back. An ordinary file always is, so
 * that nothing stays on it that nobody has compared.
 */
const isMadeAnew = ({ was, now }: Change) =>
  !(was && now && isSameContent(was, now) && (was.named ?? was.kind === 'folder'));

/** The names of what changed, without the folders around it. */
function namesOf(all: Iterable<[Path, boolean]>): string[] {
  const list = [...all];
  const around = new Set<Path>();
  for (const [path] of list)
    for (let at = parentOf(path); at && !around.has(at); at = parentOf(at)) around.add(at);
  return list
    .filter(([path]) => !around.has(path))
    .map(([path, isFolder]) => (path === '' ? '.' : shown(path)) + (isFolder ? '/' : ''))
    .sort();
}

/** If the first folder is the second one or in it, whatever names and links lead there. */
function isIn(folder: string, other: string): boolean {
  const way = relative(other, realpathSync.native(folder));
  return way !== '..' && !way.startsWith(`..${sep}`) && !isAbsolute(way);
}

/** Reads a file of a run that has to be there as a whole or not at all. */
function readWhole(file: string): unknown {
  const text = textOf(file);
  if (text === undefined) return undefined;
  if (!isJson(text)) throw unreadable(file);
  return JSON.parse(text);
}

/** The state of a project before a session. It is on the disk, so that it is also there after a crash. */
export class Picture {
  readonly #run: string;
  readonly #file: string;
  readonly #putting: string;
  readonly #contents: Contents;

  constructor(run: string) {
    this.#run = run;
    this.#file = join(run, 'before.json');
    this.#putting = join(run, 'before.changed.json');
    this.#contents = new Contents(join(run, 'before.content'));
  }

  /** What the session was for, if nobody has compared its project yet. */
  get purpose(): string | undefined {
    return this.#before()?.purpose;
  }

  /** What was put back so far, also by an earlier start that could not do all of it. */
  get told(): Told | undefined {
    const putting = this.#read();
    return putting && { folder: putting.folder, what: namesOf(putting.changed) };
  }

  #before = () => readWhole(this.#file) as Before | undefined;
  #read = () => readWhole(this.#putting) as Putting | undefined;

  async take(folder: string, purpose: string): Promise<void> {
    const project = await projectOf(folder);
    if (isIn(this.#run, project))
      throw new Problem(
        `The record of this run in ${this.#run} is inside of the project, where a session that may only read would seem to change it.`,
        'Choose a folder outside of the project for the run.',
      );
    this.forget();
    try {
      this.#contents.open();
      const place = new Folder(project);
      const { id } = place;
      const { tree, stores } = await new Look(project, place, { contents: this.#contents }).all();
      const before: Before = { purpose, project, id, entries: [...tree], stores: [...stores] };
      writeWhole(this.#file, JSON.stringify(before));
    } catch (error) {
      throw error instanceof Problem ? error : cannotTell(project, error);
    } finally {
      this.#contents.close();
    }
  }

  /**
   * Makes the project as it was, and keeps what was different in a folder of the run, without secrets. The
   * first of these names that is free is taken for it. The picture stays until \`forget\`, so that nothing is
   * lost before it is in the record.
   */
  async compare(
    nameFor: (number: number) => string,
    secrets: Pick<Secrets, 'cleanBytes'>,
  ): Promise<Rest> {
    const before = this.#before();
    if (!before) throw new Error('There is no picture to compare with.');
    let number = 1;
    while (existsSync(join(this.#run, nameFor(number)))) number++;
    const putting = this.#read() ?? { folder: nameFor(number), changed: [] };
    const without = `If you do not need this any more, delete ${this.#file}, and start the run again.`;
    const work = new PuttingBack(before, putting, this.#contents, this.#run, secrets, (now) => {
      writeWhole(this.#putting, JSON.stringify(now));
    });
    return work.done(without);
  }

  /** In this order, because without the first one the others mean nothing. */
  forget(): void {
    for (const file of [this.#file, this.#putting]) rmSync(file, { force: true });
    this.#contents.remove();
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
  readonly #stores: Before['stores'];
  readonly #contents: Contents;
  readonly #run: string;
  readonly #folder: Folder;
  readonly #asideFolder: string;
  readonly #aside: Aside;
  readonly #name: string;
  /** Everything that was different, and if it is a folder. */
  readonly #changed: Map<Path, boolean>;
  readonly #write: (putting: Putting) => void;
  /** Which versions are kept already, because one that cannot go away is tried again. */
  readonly #kept = new Map<Path, string>();
  #areStoresWhole = false;
  /** Stores in which somebody has cleaned up. Nothing is missing there that a branch or a stash needs. */
  readonly #cleaned = new Set<Path>();
  /** What is still different, and the first thing that did not work in this round. */
  #open: Change[] = [];
  #error: unknown;

  constructor(
    before: Before,
    putting: Putting,
    contents: Contents,
    run: string,
    secrets: Pick<Secrets, 'cleanBytes'>,
    write: (putting: Putting) => void,
  ) {
    this.#project = before.project;
    this.#before = new Map(before.entries);
    this.#stores = before.stores;
    this.#contents = contents;
    this.#run = run;
    this.#folder = new Folder(before.project, before.id);
    this.#name = putting.folder;
    this.#asideFolder = join(run, putting.folder);
    this.#aside = new Aside(this.#asideFolder, secrets);
    this.#changed = new Map(putting.changed);
    this.#write = write;
  }

  async done(without: string): Promise<Rest> {
    let failures = 0;
    for (let round = 0; round < ROUNDS; round++) {
      this.#error = undefined;
      try {
        const rest = await this.#round();
        if (rest) return rest;
      } catch (error) {
        if (error instanceof Problem) throw new Problem(error.message, `${error.next} ${without}`);
        this.#error ??= error;
      }
      if (this.#error === undefined) continue;
      const { code = '' } = this.#error as NodeJS.ErrnoException;
      if (++failures === failuresFor(code)) break;
      await sleep(100 * 2 ** failures);
    }
    const names = namesOf(this.#open.map(({ path }) => [path, false]));
    const what = names.length
      ? `A session that may only read changed ${this.#project}, and this could not be put back: ${names.join(', ')}.`
      : `Nobody can tell if a session that may only read changed ${this.#project}.`;
    const kept = this.#changed.size ? ` What the session wrote is in ${this.#asideFolder}.` : '';
    throw new Problem(
      `${what} ${this.#error instanceof Error ? this.#error.message : ''}`.trim(),
      `Look at the project with "git status". When no other program uses these files, start the run again.${kept} ${without}`,
    );
  }

  /** Puts back what is different. Gives the rest when nothing was. */
  async #round(): Promise<Rest | undefined> {
    if (!this.#folder.isHere)
      throw new Problem(
        `The folder of the project ${this.#project} is not there any more, or another one is in its place. So nobody can tell if a session that may only read changed something, and nothing was put back.`,
        'Put the folder from before back to this place, and start the run again.',
      );
    if (!this.#areStoresWhole) await this.#checkStores();
    this.#areStoresWhole = true;

    // The rules come first, because Git would say something else with the ones of the session.
    const roots = [...this.#before.keys()].filter(
      (path) => isRule(path) && !isInGit(path) && this.#folder.isInside(path),
    );
    const isOfRules = (path: Path) =>
      roots.some((root) => path === root || path.startsWith(`${root}/`));
    const rules = new Map([...this.#before].filter(([path]) => isOfRules(path)));
    const look = () => new Look(this.#project, this.#folder, { before: this.#before });
    const ofRules = compare(rules, (await look().rules(roots)).tree).changes;
    if (ofRules.length) {
      await this.#putBack(ofRules);
      return undefined;
    }
    const { tree } = await look().all();
    const { changes, stays } = compare(this.#before, tree);
    if (changes.length) {
      await this.#putBack(changes);
      return undefined;
    }
    if (this.#changed.size) mkdirSync(this.#asideFolder, { recursive: true, mode: 0o700 });
    const isFolder = (path: Path) => (tree.get(path) ?? this.#before.get(path))?.kind === 'folder';
    const stores = new Set(this.#stores.map(([store]) => store));
    const hidden = [...this.#before, ...tree].filter(
      ([path, { kind, named, toFolder }]) =>
        toFolder ?? (named && kind === 'folder' && !stores.has(path)),
    );
    return {
      stays: namesOf(
        [...new Set([...stays, ...this.#cleaned])].map((path) => [path, isFolder(path)]),
      ),
      notLookedInto: [...new Set(hidden.map(([path]) => shown(path)))].sort(),
    };
  }

  /**
   * Files of a store can only go away when somebody cleans it up. That is well as long as nothing is missing.
   * Otherwise nothing at all is changed here, because the session can have moved what is missing.
   */
  async #checkStores(): Promise<void> {
    for (const [store, names] of this.#stores) {
      const isThere =
        this.#folder.isInside(store) && this.#folder.describe(store)?.kind === 'folder';
      const there = new Set(isThere ? this.#folder.filesIn(store) : []);
      if (isThere && names.every((name) => there.has(name))) continue;
      const lost = isThere
        ? await this.#withCopy(parentOf(store), true, (copy) =>
            whatIsLost(copy, join(this.#project, shown(store))),
          )
        : `${shown(store)} is not in its place.`;
      if (lost === undefined) {
        this.#cleaned.add(store);
        continue;
      }
      throw new Problem(
        `A session that may only read has removed something from the repository in ${this.#project} for good: ${lost} Nothing was put back, so that nothing else gets lost.`,
        'Look at the project. If the session has moved it, move it back, and start the run again. Otherwise get it from a backup or from another copy of the repository, for example with "git fetch".',
      );
    }
  }

  /** Lets Git look at a repository as it was before the session. Without the store, because it stays. */
  async #withCopy<Value>(
    place: Path,
    isWhole: boolean,
    work: (copy: string) => Promise<Value>,
  ): Promise<Value> {
    const copy = join(this.#run, 'before.git');
    const remove = () => {
      rmSync(copy, { recursive: true, force: true });
    };
    remove();
    try {
      for (const name of ['objects', 'refs']) mkdirSync(join(copy, name), { recursive: true });
      const folder = new Folder(copy);
      for (const [path, entry] of this.#before) {
        const name = path.startsWith(`${place}/`) ? path.slice(place.length + 1) : '';
        const isWanted = isWhole ? !name.startsWith('modules') : !name.includes('/');
        if (name && isWanted && !entry.named && (isWhole || entry.kind !== 'folder'))
          folder.make(name, entry, this.#contents);
      }
      return await work(copy);
    } finally {
      remove();
    }
  }

  async #putBack(changes: Change[]): Promise<void> {
    this.#open = changes;
    changes.sort((a, b) => (a.path < b.path ? -1 : 1));
    const told: Change[] = [];
    for (const change of changes) if (!(await this.#isSameIndex(change))) told.push(change);
    for (const { path, was, now } of told) this.#changed.set(path, (now ?? was)?.kind === 'folder');
    // From here on, this program can end at any time, and the next start still knows all of it.
    if (told.length) this.#write({ folder: this.#name, changed: [...this.#changed] });

    // What is inside comes before the folder around it, and for making them it is the other way around.
    const anew = changes.filter(isMadeAnew);
    for (const change of anew.toReversed())
      this.#trying(change, () => {
        this.#takeAway(change, told.includes(change));
      });
    for (const { path, was } of anew)
      this.#trying({ path }, () => {
        if (was) this.#folder.make(path, was, this.#contents);
      });
    for (const { path, was } of changes.toReversed())
      if (was?.kind === 'file' || was?.kind === 'folder')
        this.#trying({ path }, () => {
          this.#folder.setMode(path, was.mode);
          // Git trusts the time of its index. All other files get a new one, so that tools notice them.
          if (was.kind === 'file' && isInGit(path) && was.time !== undefined)
            this.#folder.setTime(path, was.time);
        });
  }

  /** If it is the index of a repository, and says the same as before. Then nobody has changed something. */
  async #isSameIndex({ path, was, now }: Change): Promise<boolean> {
    const place = parentOf(path);
    if (nameOf(path) !== 'index' || !isGitPlace(place, this.#before)) return false;
    if (was?.kind !== 'file' || now?.kind !== 'file') return false;
    return this.#withCopy(place, false, (copy) =>
      isSameIndex(copy, join(copy, 'index'), join(this.#project, shown(path))),
    );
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
  #takeAway({ path, was, now }: Change, isTold: boolean): void {
    if (!now) return;
    if (was?.kind === 'file') this.#contents.check(was);
    const isNew = isTold && !(was && isSameContent(was, now)) && this.#kept.get(path) !== now.is;
    if (isNew && now.kind === 'file')
      this.#aside.keep(path, now.size ?? 0, (onPiece) => {
        this.#folder.read(path, onPiece);
      });
    if (isNew && now.kind === 'link')
      this.#aside.keep(path, 0, (onPiece) => {
        onPiece(Buffer.from(now.is, 'latin1'));
      });
    this.#kept.set(path, now.is);
    this.#folder.remove(path, now);
  }
}
