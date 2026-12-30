// Makes sure that a session which may only read has changed nothing. An agent can be kept from its own
// tools for editing, but every command that it runs can write files too. So this compares the project
// before and after, keeps what is different in another place, and puts everything back.
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { Problem } from '../messages/index.js';
import {
  branchesElsewhere,
  foldersOf,
  innerFiles,
  isSameInner,
  putInnerBack,
  putStashesBack,
  stashesOf,
  type GitFolders,
  type InnerFile,
} from './git-folder.js';
import { git, listFrom, textFrom } from './git.js';
import { Secrets } from './secrets.js';

const windows = process.platform === 'win32';

interface File {
  /** The fingerprint under which Git keeps the exact content. */
  content: string;
  kind: 'file' | 'program' | 'link';
}

/** Everything of a project that a session could change, except what is in folders that Git ignores. */
export interface Photograph {
  project: string;
  files: Map<string, File>;
  /** The branch that is checked out, or the commit when there is none. */
  head: string;
  /** Every branch and tag with its commit. */
  names: Map<string, string>;
  stashes: string[];
  /** What is staged, in words for comparing and in bytes for putting back. */
  staged: string;
  index: Buffer | undefined;
  folders: GitFolders;
  /** The settings and hooks of the repository. */
  inner: Map<string, InnerFile>;
  /** Files that Git ignores, with a fingerprint. Their content is kept nowhere, because it can be secret. */
  ignored: Map<string, string>;
  /** Folders that Git ignores. They are only named, because they can hold hundreds of thousands of files. */
  hidden: string[];
  /** Other repositories inside of this one. */
  nested: string[];
  /** Folders without any file, which Git itself does not know. */
  empty: string[];
}

/** What was different afterward. */
export interface Difference {
  /** This is as before again, and what it was in the meantime is kept. */
  putBack: string[];
  /** What Git ignores, and what others do in the same repository. It is only named and stays as it is. */
  stays: string[];
  /** Folders in which nobody looked. */
  notLookedInto: string[];
}

/** Undefined when nothing is there, also when a file stands where one of its folders was. */
function aboutFile(path: string) {
  try {
    return lstatSync(path);
  } catch (error) {
    if (/^(ENOENT|ENOTDIR)$/.test((error as NodeJS.ErrnoException).code ?? '')) return undefined;
    throw error;
  }
}

/** The fingerprints of files. Without filters, so that also the ends of lines come back as they were. */
async function fingerprints(
  project: string,
  names: readonly string[],
  keep: boolean,
): Promise<Map<string, string>> {
  const args = ['hash-object', ...(keep ? ['-w'] : []), '--no-filters'];
  const found = new Map<string, string>();
  const many = names.filter((name) => !/[\n"]/.test(name));
  if (many.length) {
    const input = many.map((name) => `${name}\n`).join('');
    const answers = (await git(project, [...args, '--stdin-paths'], { input })).toString();
    many.forEach((name, i) => found.set(name, answers.split('\n')[i] ?? ''));
  }
  for (const name of names)
    if (!found.has(name)) found.set(name, await textFrom(project, [...args, '--', name]));
  return found;
}

async function filesOf(project: string) {
  const names = await listFrom(project, [
    ...['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  ]);
  const kinds = new Map<string, File['kind']>();
  const nested: string[] = [];
  for (const name of names) {
    const about = aboutFile(join(project, name));
    if (about?.isSymbolicLink()) kinds.set(name, 'link');
    else if (about?.isFile()) kinds.set(name, !windows && about.mode & 0o100 ? 'program' : 'file');
    // A repository of its own is not a part of this one. A folder can also stand where a file was.
    else if (about?.isDirectory() && aboutFile(join(project, name, '.git'))) nested.push(name);
  }
  const ordinary = [...kinds].filter(([, kind]) => kind !== 'link').map(([name]) => name);
  const content = await fingerprints(project, ordinary, true);
  for (const [name, kind] of kinds) {
    if (kind !== 'link') continue;
    const input = readlinkSync(join(project, name));
    const args = ['hash-object', '-w', '--no-filters', '--stdin'];
    content.set(name, (await git(project, args, { input })).toString().trim());
  }
  const files = new Map(
    [...kinds].map(([name, kind]) => [name, { kind, content: content.get(name) ?? '' }]),
  );
  return { files, nested };
}

/** The folders in this one that hold nothing at all, or this one itself. */
function emptyIn(project: string, folder: string): string[] {
  const entries = readdirSync(join(project, folder), { withFileTypes: true });
  if (entries.length === 0) return [folder];
  return entries
    .filter((entry) => entry.isDirectory() && entry.name !== '.git')
    .flatMap((entry) => emptyIn(project, `${folder}${entry.name}/`));
}

async function emptyFolders(project: string): Promise<string[]> {
  const names = await listFrom(project, [
    ...['ls-files', '-z', '--others', '--exclude-standard', '--directory'],
  ]);
  return names
    .filter((name) => name.endsWith('/') && !aboutFile(join(project, name, '.git')))
    .flatMap((name) => emptyIn(project, name));
}

/** Every file in this folder and in those inside of it. A link counts as a file, wherever it points to. */
function filesIn(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return filesIn(path);
    return entry.isFile() || entry.isSymbolicLink() ? [path] : [];
  });
}

async function ignoredIn(project: string) {
  const names = await listFrom(project, [
    ...['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory'],
  ]);
  const files = names.filter((name) => aboutFile(join(project, name))?.isFile());
  // Another program can hold such a file, for example a database. Then only a change of that is noticed.
  const one = (name: string) =>
    fingerprints(project, [name], false).catch(() => new Map([[name, 'cannot be read']]));
  const oneByOne = async () => {
    const found = new Map<string, string>();
    for (const name of files) for (const [key, value] of await one(name)) found.set(key, value);
    return found;
  };
  return {
    ignored: await fingerprints(project, files, false).catch(oneByOne),
    hidden: names.filter((name) => name.endsWith('/')),
  };
}

async function namesOf(project: string): Promise<Map<string, string>> {
  const lines = await textFrom(project, ['for-each-ref', '--format=%(refname) %(objectname)']);
  const names = lines.split('\n').map((line): [string, string] => {
    const [name = '', commit = ''] = line.trim().split(' ');
    return [name, commit];
  });
  // This one is only the newest of all stashes.
  return new Map(names.filter(([name]) => name && name !== 'refs/stash'));
}

export async function photograph(folder: string): Promise<Photograph> {
  let project: string;
  try {
    project = await textFrom(folder, ['rev-parse', '--show-toplevel']);
  } catch (error) {
    if (error instanceof Problem) throw error;
    throw new Problem(
      `The folder ${folder} is not in a Git repository, so nobody could tell what a session changes there.`,
      'Start in a folder with a Git repository.',
    );
  }
  const parts = Promise.all([
    filesOf(project),
    ignoredIn(project),
    emptyFolders(project),
    textFrom(project, ['symbolic-ref', '--quiet', 'HEAD']).catch(() =>
      textFrom(project, ['rev-parse', 'HEAD']),
    ),
    namesOf(project),
    stashesOf(project),
    textFrom(project, ['ls-files', '--stage', '-z']),
    foldersOf(project),
  ]).catch((error: unknown) => {
    const why = error instanceof Error ? error.message : String(error);
    throw new Problem(
      `Git cannot tell the state of ${project}: ${why}`,
      'Run "git status" in that folder. When it works, start the run again.',
    );
  });
  const [{ files, nested }, { ignored, hidden }, empty, head, names, stashes, staged, folders] =
    await parts;
  return {
    ...{ project, files, head, names, stashes, staged, folders, ignored, hidden, nested, empty },
    index: aboutFile(folders.index) ? readFileSync(folders.index) : undefined,
    inner: innerFiles(folders),
  };
}

/** For a file, so that the comparison is possible also when the program has ended in between. */
export const photographAsText = (photo: Photograph): string =>
  JSON.stringify({
    ...photo,
    files: [...photo.files],
    names: [...photo.names],
    ignored: [...photo.ignored],
    index: photo.index?.toString('base64'),
    inner: [...photo.inner].map(([name, one]) => [
      name,
      { ...one, bytes: one.bytes.toString('base64') },
    ]),
  });

export function photographFromText(text: string): Photograph {
  type Entries<Value> = [string, Value][];
  type Kept = Omit<Photograph, 'files' | 'names' | 'ignored' | 'index' | 'inner'> & {
    files: Entries<File>;
    names: Entries<string>;
    ignored: Entries<string>;
    index?: string;
    inner: Entries<Omit<InnerFile, 'bytes'> & { bytes: string }>;
  };
  const kept = JSON.parse(text) as Kept;
  return {
    ...kept,
    files: new Map(kept.files),
    names: new Map(kept.names),
    ignored: new Map(kept.ignored),
    index: kept.index === undefined ? undefined : Buffer.from(kept.index, 'base64'),
    inner: new Map(
      kept.inner.map(([name, one]) => [name, { ...one, bytes: Buffer.from(one.bytes, 'base64') }]),
    ),
  };
}

/** The names that are only in one of them, or not the same in both. */
const different = <Value>(
  before: ReadonlyMap<string, Value>,
  now: ReadonlyMap<string, Value>,
  isSame: (a?: Value, b?: Value) => boolean = (a, b) => a === b,
) =>
  [...new Set([...before.keys(), ...now.keys()])].filter(
    (name) => !isSame(before.get(name), now.get(name)),
  );

/** What is in the first list and not in the second one. */
const onlyIn = (some: readonly string[], others: readonly string[]) =>
  some.filter((name) => !others.includes(name));

const isSameFile = (a?: File, b?: File) => a?.content === b?.content && a?.kind === b?.kind;

/** Removes a file or an empty folder, and the folders that are empty without it. */
function remove(project: string, name: string): void {
  if (!name.endsWith('/')) rmSync(join(project, name), { force: true });
  try {
    for (
      let folder = name.endsWith('/') ? name : dirname(name);
      folder !== '.';
      folder = dirname(folder)
    )
      rmdirSync(join(project, folder));
  } catch {
    // It still holds something.
  }
}

async function write(project: string, name: string, { content, kind }: File): Promise<void> {
  const file = join(project, name);
  const bytes = await git(project, ['cat-file', 'blob', content]);
  mkdirSync(dirname(file), { recursive: true });
  rmSync(file, { force: true });
  if (kind === 'link') symlinkSync(bytes.toString(), file);
  else {
    writeFileSync(file, bytes);
    if (!windows) chmodSync(file, kind === 'program' ? 0o755 : 0o644);
  }
}

/**
 * Compares the project with how it was. What is different is kept in the folder `aside` and put back.
 * The secrets are taken out of what is kept.
 */
export async function putBack(
  before: Photograph,
  aside: string,
  secrets: Pick<Secrets, 'cleanBytes'> = new Secrets({}),
): Promise<Difference> {
  const { project } = before;
  const changed = new Set<string>();
  const keep = (name: string, bytes: Buffer) => {
    const kept = join(aside, name);
    mkdirSync(dirname(kept), { recursive: true });
    writeFileSync(kept, secrets.cleanBytes(bytes));
  };
  /** Of a link, only the place that it points to is kept. */
  const keepFile = (name: string) => {
    const path = join(project, name);
    const isLink = aboutFile(path)?.isSymbolicLink();
    keep(name, isLink ? Buffer.from(readlinkSync(path)) : readFileSync(path));
  };

  /** Puts everything back that is different now. Gives what stays when nothing was. */
  const round = async (): Promise<Omit<Difference, 'putBack'> | undefined> => {
    // The settings come first, because they decide what Git says about everything else.
    const inner = innerFiles(before.folders);
    for (const name of different(before.inner, inner, isSameInner)) {
      changed.add(`.git/${name}`);
      const [then, now] = [before.inner.get(name), inner.get(name)];
      if (now) keep(join('of-git', name), now.bytes);
      putInnerBack((then ?? now)?.path ?? '', then);
    }

    const now = await photograph(project);
    const files = different(before.files, now.files, isSameFile);
    const allNames = different(before.names, now.names);
    const elsewhere = allNames.length ? await branchesElsewhere(project, now.head) : new Set();
    const names = allNames.filter((name) => !elsewhere.has(name));
    const folders = [
      ...onlyIn(now.nested, before.nested),
      ...onlyIn(now.empty, before.empty),
      ...onlyIn(before.empty, now.empty),
    ];
    const isSameList = before.stashes.join('\n') === now.stashes.join('\n');
    const other = [
      ...names,
      ...(isSameList ? [] : ['the stashes']),
      ...(before.head === now.head ? [] : ['the checked out branch']),
      ...(before.staged === now.staged ? [] : ['what is staged']),
    ];
    if (files.length + other.length + folders.length === 0)
      return {
        stays: [
          ...different(before.ignored, now.ignored),
          ...onlyIn(now.hidden, before.hidden),
          ...onlyIn(before.hidden, now.hidden),
          ...onlyIn(before.nested, now.nested),
          ...allNames
            .filter((name) => elsewhere.has(name))
            .map((name) => `${name}, which is checked out in another worktree`),
        ],
        notLookedInto: [...new Set([before.hidden, now.hidden, before.nested, now.nested].flat())]
          .map((name) => name.replace(/\/$/, ''))
          .sort(),
      };
    for (const name of [...files, ...folders, ...other]) changed.add(name);

    for (const name of files) if (now.files.has(name)) keepFile(name);
    // Nothing points to these commits any more after this. With their names, a person can still find them.
    if (names.length || !isSameList || before.head !== now.head) {
      const lines = [
        `checked out: ${now.head}`,
        ...names.map((name) => `${name}: ${now.names.get(name) ?? 'removed'}`),
        ...now.stashes.map((stash) => `stash: ${stash.split('\u001f').join(' ')}`),
      ];
      keep('of-git/names.txt', Buffer.from(`${lines.join('\n')}\n`));
    }
    // A repository that the session made is moved away as a whole.
    for (const name of onlyIn(now.nested, before.nested)) {
      const folder = join(project, name);
      for (const path of filesIn(folder)) keepFile(relative(project, path));
      rmSync(folder, { recursive: true, force: true });
    }
    for (const name of onlyIn(now.empty, before.empty)) remove(project, name);
    // First everything goes away that is new, because a file can stand where a folder was.
    for (const name of files) if (!before.files.has(name)) remove(project, name);
    for (const name of files) {
      const file = before.files.get(name);
      if (file) await write(project, name, file);
    }
    for (const name of onlyIn(before.empty, now.empty))
      mkdirSync(join(project, name), { recursive: true });
    for (const name of names) {
      const commit = before.names.get(name);
      await git(project, ['update-ref', ...(commit === undefined ? ['-d', name] : [name, commit])]);
    }
    if (!isSameList) await putStashesBack(project, before.stashes);
    if (before.head !== now.head)
      await (before.head.startsWith('refs/')
        ? git(project, ['symbolic-ref', 'HEAD', before.head])
        : git(project, ['update-ref', '--no-deref', 'HEAD', before.head]));
    if (before.staged !== now.staged) {
      const { index: file } = before.folders;
      // A new repository has none until something is staged for the first time.
      if (before.index) writeFileSync(file, before.index);
      else rmSync(file, { force: true });
    }
    return undefined;
  };

  let why = '';
  try {
    // One change can hide another one, such as a new entry in .gitignore. So it looks until all is well.
    for (let tries = 0; tries < 5; tries++) {
      const rest = await round();
      if (rest) return { putBack: [...changed], ...rest };
    }
  } catch (error) {
    why = ` ${error instanceof Error ? error.message : String(error)}`;
  }
  const what = changed.size
    ? `A session that may only read changed ${project}, and it could not be put back: ${[...changed].join(', ')}.`
    : `Nobody can tell if a session that may only read changed ${project}.`;
  throw new Problem(
    what + why,
    `Look at the project with "git status".${changed.size ? ` What the session wrote is in ${aside}.` : ''}`,
  );
}
