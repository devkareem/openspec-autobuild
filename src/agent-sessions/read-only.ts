// Makes sure that a session which may only read has changed nothing. An agent can be kept from its own
// tools for editing, but every command that it runs can write files too. So this compares the project
// before and after, keeps what is different in another place, and makes everything as it was.
//
// A project is one folder of files, and `.git` is one of them. Commits, branches, stashes, an unfinished
// merge and the settings are only files in there, so none of them needs a way of its own, and none can be
// forgotten. Of all of them there is a complete copy, so nobody has to ask if something is lost.
//
// Only what was there before the session decides what may happen here. A session can have left anything
// behind, so nothing is concluded from that. And what happens is written down before it happens.
//
// What nobody knows, such as the content of a file that cannot be read, is said and never guessed.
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
import { cannotTell, ignoredIn, isSameIndex, projectOf } from './git.js';
import type { Secrets } from './secrets.js';
import { Contents, fold, Folder, parentOf, shown, type Entry, type Path } from './tree.js';
import { isJson, textOf, unreadable, writeWhole } from './whole-file.js';

/** What was different afterward, apart from what was put back. */
export interface Rest {
  /** What is only known by its name, such as files that Git ignores. It stays as it is. */
  stays: string[];
  /** Where nobody could look, such as inside of a folder that Git ignores. */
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

/** The names in the store of a repository or a submodule say nothing to a person, and there can be thousands. */
const STORE = /^(.*\/)?\.git\/(modules\/((?!(refs|logs)\/)[^/]+\/)+)?(lfs\/)?objects(?=\/)/;

const isSameContent = (a: Entry, b: Entry) => a.kind === b.kind && a.is === b.is;
const isSame = (a?: Entry, b?: Entry) =>
  a === undefined || b === undefined ? a === b : isSameContent(a, b) && a.mode === b.mode;

/** One look at the files of a project. */
class Look {
  readonly tree: Tree = new Map();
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
    const within = (name: string) => (folder ? `${folder}/${name}` : name);
    // A new one is asked too. What it does not ignore goes away, and with it everything that it says.
    if (!inGit && names.includes('.git')) await this.#askGit(folder);
    for (const name of names) await this.#one(within(name), inGit, isNew);
  }

  async #one(path: Path, inGit: boolean, isNew: boolean): Promise<void> {
    if (++this.#count % 100 === 0) await breathe();
    const isNamed = this.#isNamed(path, inGit, isNew);
    const entry = isNamed ? this.#folder.name(path) : this.#folder.describe(path, this.#contents);
    if (!entry) return;
    this.tree.set(path, entry);
    if (entry.kind !== 'folder' || isNamed) return;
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
      // A lock is only there while some Git works, and must not come back.
    } else if (inGit) return path.endsWith('.lock');
    // A rule that ignores itself would hide everything next to it.
    return !isRule(path) && this.#ignored.has(path);
  }

  async #askGit(repository: Path): Promise<void> {
    try {
      const names = await ignoredIn(join(this.#project, shown(repository)));
      for (const name of names) this.#ignored.add(repository ? `${repository}/${name}` : name);
    } catch (error) {
      // Without an answer, nothing is ignored. So all of it is looked at, and after a session everything new
      // is kept in the other place. Putting back never depends on Git.
      if (repository === '' && !this.#before) throw error;
    }
  }
}

interface Change {
  path: Path;
  was: Entry | undefined;
  now: Entry | undefined;
}

interface Difference {
  /** What has to be put back. */
  changes: Change[];
  /** What stays, because nobody has a copy of it. */
  stays: Path[];
  /** What nobody could read before or now, so nobody knows if it is different. */
  unknown: Path[];
}

function compare(before: Tree, now: Tree): Difference {
  const holdsNamed = new Set<Path>();
  for (const [path, { named }] of now)
    if (named) for (let at = parentOf(path); at; at = parentOf(at)) holdsNamed.add(at);
  const changes: Change[] = [];
  const stays: Path[] = [];
  const unknown: Path[] = [];
  for (const path of new Set([...before.keys(), ...now.keys()])) {
    const change: Change = { path, was: before.get(path), now: now.get(path) };
    const { was, now: is } = change;
    if (was && is && (was.unread ?? is.unread)) {
      unknown.push(path);
      continue;
    }
    if (isSame(was, is)) continue;
    // Rights can be put back without a copy.
    if (was && is && isSameContent(was, is)) changes.push(change);
    // Nobody but its own program can make something like a socket again.
    else if (was?.named || is?.named || was?.kind === 'other') stays.push(path);
    // A new folder around something that stays has to stay too.
    else if (was || is?.kind !== 'folder' || !holdsNamed.has(path)) changes.push(change);
  }
  return { changes, stays, unknown };
}

/**
 * If it is taken away and made anew, and does not only get its rights back. An ordinary file always is, so
 * that nothing stays on it that nobody has compared.
 */
const isMadeAnew = ({ was, now }: Change) =>
  !(was && now && isSameContent(was, now) && (was.named ?? was.kind === 'folder'));

/**
 * The names of what changed, without the folders around it. What a person works on comes first, and a store
 * of Git has one name for everything in it.
 */
function namesOf(all: Iterable<[Path, boolean]>): string[] {
  const list = new Map<Path, boolean>();
  for (const [path, isFolder] of all) {
    const [store] = STORE.exec(path) ?? [];
    list.set(store ?? path, store === undefined ? isFolder : true);
  }
  const around = new Set<Path>();
  for (const path of list.keys())
    for (let at = parentOf(path); at && !around.has(at); at = parentOf(at)) around.add(at);
  const names = (ofGit: boolean) =>
    [...list]
      .filter(([path]) => !around.has(path) && isInGit(path) === ofGit)
      .map(([path, isFolder]) => (path === '' ? '.' : shown(path)) + (isFolder ? '/' : ''))
      .sort();
  return [...names(false), ...names(true)];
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

/**
 * The state of a project before a session. It is on the disk, so that it is also there after a crash. All of
 * it is in one folder, and nothing of it stays when nobody needs it any more, because it can hold secrets.
 */
export class Picture {
  readonly #run: string;
  readonly #folder: string;
  /** Written last, so the picture is complete when this is there. */
  readonly #file: string;
  readonly #putting: string;
  readonly #contents: Contents;

  constructor(run: string) {
    this.#run = run;
    this.#folder = join(run, 'before');
    this.#file = join(this.#folder, 'project.json');
    this.#putting = join(this.#folder, 'changed.json');
    this.#contents = new Contents(join(this.#folder, 'content'));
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
      mkdirSync(this.#folder, { mode: 0o700 });
      this.#contents.open();
      const place = new Folder(project);
      const { id } = place;
      const { tree } = await new Look(project, place, { contents: this.#contents }).all();
      await place.askForLinks(tree);
      this.#contents.close();
      const before: Before = { purpose, project, id, entries: [...tree] };
      writeWhole(this.#file, JSON.stringify(before));
    } catch (error) {
      this.#contents.close();
      this.forget();
      throw error instanceof Problem ? error : cannotTell(project, error);
    }
  }

  /**
   * Makes the project as it was, and keeps what was different in a folder of the run, without secrets. The
   * first of these names that is free is taken for it. The picture stays until `forget`, so that nothing is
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
    const work = new PuttingBack(before, putting, {
      ...{ contents: this.#contents, secrets, aside: join(this.#run, putting.folder) },
      copy: join(this.#folder, 'git'),
      write: (now) => {
        writeWhole(this.#putting, JSON.stringify(now));
      },
    });
    return work.done(
      `If you do not need this any more, delete the folder ${this.#folder}, and start the run again.`,
    );
  }

  /** In this order, because without the first one the others mean nothing. */
  forget(): void {
    // Something like a virus scanner can hold them for some seconds. Together this waits up to 20.
    const patient = { recursive: true, force: true, maxRetries: 20, retryDelay: 100 };
    rmSync(this.#file, patient);
    rmSync(this.#folder, patient);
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
    const cleaned = this.#secrets.cleanBytes(Buffer.from(name, 'latin1')).toString('latin1');
    // The name of a secret can have signs that Windows does not allow in the name of a file.
    const fd = this.#open(cleaned === name ? name : cleaned.replace(/[\\:*?"<>|]/g, '-'));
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

  /**
   * A name can be taken already, such as when a file is changed again in the meantime. And without its secret
   * it can be too long for the system. Whatever is wrong with it, the file is kept under a plain name then.
   */
  #open(path: Path, isPlain = false): number {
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
        if (tries < 100 && /^(EEXIST|ENOTDIR|EISDIR)$/.test(code)) continue;
        if (isPlain || !/^(ENOENT|EINVAL|ENAMETOOLONG|EILSEQ)$/.test(code)) throw error;
        return this.#open(`other-name/${path.replace(/[^\w.-]+/g, '-').slice(-80)}`, true);
      }
    }
  }
}

/** What putting back needs from the picture. */
interface Tools {
  contents: Contents;
  secrets: Pick<Secrets, 'cleanBytes'>;
  /** Where the versions of the session are kept. */
  aside: string;
  /** Where Git can look at a repository as it was. */
  copy: string;
  write: (putting: Putting) => void;
}

/** Looks and puts back until a look finds nothing different any more. */
class PuttingBack {
  readonly #project: string;
  readonly #before: Tree;
  readonly #tools: Tools;
  readonly #folder: Folder;
  readonly #aside: Aside;
  readonly #name: string;
  /** Everything that was different, and if it is a folder. */
  readonly #changed: Map<Path, boolean>;
  /** Which versions are kept already, because one that cannot go away is tried again. */
  readonly #kept = new Map<Path, string>();
  /** What is still different, and the first thing that did not work in this round. */
  #open: Change[] = [];
  #error: unknown;

  constructor(before: Before, putting: Putting, tools: Tools) {
    this.#project = before.project;
    this.#before = new Map(before.entries);
    this.#tools = tools;
    this.#folder = new Folder(before.project, before.id);
    this.#name = putting.folder;
    this.#aside = new Aside(tools.aside, tools.secrets);
    this.#changed = new Map(putting.changed);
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
    const kept = this.#changed.size ? ` What the session wrote is in ${this.#tools.aside}.` : '';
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
    const { changes, stays, unknown } = compare(this.#before, tree);
    if (changes.length) {
      await this.#putBack(changes);
      return undefined;
    }
    if (this.#changed.size) mkdirSync(this.#tools.aside, { recursive: true, mode: 0o700 });
    const isFolder = (path: Path) => (tree.get(path) ?? this.#before.get(path))?.kind === 'folder';
    const hidden = [...this.#before, ...tree].filter(
      ([, { kind, named, toFolder }]) => toFolder ?? (named && kind === 'folder'),
    );
    return {
      stays: namesOf(stays.map((path) => [path, isFolder(path)])),
      notLookedInto: [
        ...new Set([...hidden.map(([path]) => path), ...unknown].map((path) => shown(path))),
      ].sort(),
    };
  }

  async #putBack(changes: Change[]): Promise<void> {
    this.#open = changes;
    changes.sort((a, b) => (a.path < b.path ? -1 : 1));
    const told = new Set<Change>();
    for (const change of changes) if (!(await this.#isSameIndex(change))) told.add(change);
    for (const { path, was, now } of told) this.#changed.set(path, (now ?? was)?.kind === 'folder');
    // From here on, this program can end at any time, and the next start still knows all of it.
    if (told.size) this.#tools.write({ folder: this.#name, changed: [...this.#changed] });

    // What is inside comes before the folder around it, and for making them it is the other way around.
    const anew = changes.filter(isMadeAnew);
    for (const change of anew.toReversed())
      this.#trying(change, () => {
        this.#takeAway(change, told.has(change));
      });
    for (const { path, was } of anew)
      this.#trying({ path }, () => {
        if (was) this.#folder.make(path, was, this.#tools.contents);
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

  /** If it is the index of a repository and says the same as before. Then nobody has changed something. */
  async #isSameIndex({ path, was, now }: Change): Promise<boolean> {
    const place = parentOf(path);
    const isIndex = nameOf(path) === 'index' && isInGit(path);
    if (!isIndex || was?.kind !== 'file' || now?.kind !== 'file') return false;
    // Git only reads one in a repository. The files next to it are enough for that, such as the settings.
    const { copy, contents } = this.#tools;
    rmSync(copy, { recursive: true, force: true });
    for (const name of ['objects', 'refs']) mkdirSync(join(copy, name), { recursive: true });
    const folder = new Folder(copy);
    for (const [name, entry] of this.#before)
      if (parentOf(name) === place && entry.kind === 'file' && !entry.named)
        folder.make(nameOf(name), entry, contents);
    return isSameIndex(copy, join(copy, 'index'), join(this.#project, shown(path)));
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
    if (was?.kind === 'file') this.#tools.contents.check(was);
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
