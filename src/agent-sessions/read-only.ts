// Makes sure that a session which may only read has changed nothing. An agent can be kept from its own
// tools for editing, but every command that it runs can write files too. So this compares the project
// before and after, keeps what is different in another place, and puts everything back.
import { execFile } from 'node:child_process';
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  rmdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Problem } from '../messages/index.js';
import { findOnPath } from '../programs/index.js';

const windows = process.platform === 'win32';

/** Git with exact bytes in both directions. */
function git(folder: string, args: string[], input?: string): Promise<Buffer> {
  const file = findOnPath('git');
  if (file === undefined)
    throw new Problem(
      'Git was not found on this computer.',
      'Install it from https://git-scm.com.',
    );
  return new Promise((resolve, reject) => {
    const child = execFile(
      file,
      args,
      { cwd: folder, encoding: 'buffer', maxBuffer: 1 << 30, windowsHide: true },
      (error, out, err) => {
        if (error)
          reject(new Error(`git ${args[0] ?? ''}: ${err.toString().trim() || error.message}`));
        else resolve(out);
      },
    );
    child.stdin?.on('error', () => undefined);
    child.stdin?.end(input);
  });
}

const text = async (folder: string, args: string[]) => (await git(folder, args)).toString().trim();
const list = async (folder: string, args: string[]) =>
  (await git(folder, args)).toString().split('\0').filter(Boolean);

interface File {
  /** The fingerprint under which Git keeps the exact content. */
  content: string;
  kind: 'file' | 'program' | 'link';
}

/** Everything of a project that a session could change and that Git does not ignore. */
export interface Photograph {
  project: string;
  files: Map<string, File>;
  /** The branch that is checked out, or the commit when there is none. */
  head: string;
  /** Every branch, tag and stash, with its commit. */
  names: Map<string, string>;
  /** What is staged, in words for comparing and in bytes for putting back. */
  staged: string;
  index: Buffer | undefined;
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

async function filesOf(project: string): Promise<Map<string, File>> {
  const names = await list(project, [
    'ls-files',
    '-z',
    '--cached',
    '--others',
    '--exclude-standard',
  ]);
  const found = new Map<string, File['kind']>();
  for (const name of names) {
    const about = aboutFile(join(project, name));
    // A folder in this list is a repository of its own, and not a part of this one.
    if (about?.isSymbolicLink()) found.set(name, 'link');
    else if (about?.isFile()) found.set(name, !windows && about.mode & 0o100 ? 'program' : 'file');
  }
  // Without filters, so that also the ends of lines come back as they were.
  const keep = ['hash-object', '-w', '--no-filters'];
  const content = new Map<string, string>();
  const many = [...found].filter(([name, kind]) => kind !== 'link' && !/[\n"]/.test(name));
  if (many.length) {
    const asked = many.map(([name]) => `${name}\n`).join('');
    const answers = (await git(project, [...keep, '--stdin-paths'], asked)).toString().split('\n');
    many.forEach(([name], i) => content.set(name, answers[i] ?? ''));
  }
  for (const [name, kind] of found) {
    if (content.has(name)) continue;
    const answer =
      kind === 'link'
        ? await git(project, [...keep, '--stdin'], readlinkSync(join(project, name)))
        : await git(project, [...keep, '--', name]);
    content.set(name, answer.toString().trim());
  }
  return new Map(
    [...found].map(([name, kind]) => [name, { kind, content: content.get(name) ?? '' }]),
  );
}

/** Git gives a full path when the repository is somewhere else, such as for a second worktree. */
const indexFile = async (project: string) =>
  resolve(project, await text(project, ['rev-parse', '--git-path', 'index']));

export async function photograph(folder: string): Promise<Photograph> {
  let project: string;
  try {
    project = await text(folder, ['rev-parse', '--show-toplevel']);
  } catch (error) {
    if (error instanceof Problem) throw error;
    throw new Problem(
      `The folder ${folder} is not in a Git repository, so nobody could tell what a session changes there.`,
      'Start in a folder with a Git repository.',
    );
  }
  const [files, head, names, staged, index] = await Promise.all([
    filesOf(project),
    text(project, ['symbolic-ref', '--quiet', 'HEAD']).catch(() =>
      text(project, ['rev-parse', 'HEAD']),
    ),
    list(project, ['for-each-ref', '--format=%(refname) %(objectname)%00']),
    text(project, ['ls-files', '--stage', '-z']),
    indexFile(project),
  ]);
  return {
    ...{ project, files, head, staged },
    names: new Map(
      names.map((line) => {
        const [name = '', commit = ''] = line.trim().split(' ');
        return [name, commit];
      }),
    ),
    index: aboutFile(index) ? readFileSync(index) : undefined,
  };
}

const sameFile = (a?: File, b?: File) => a?.content === b?.content && a?.kind === b?.kind;

/** Removes a file, and the folders that are empty without it. */
function remove(project: string, name: string): void {
  rmSync(join(project, name), { force: true });
  try {
    for (let folder = dirname(name); folder !== '.'; folder = dirname(folder))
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
 * Gives the names of what had changed, and an empty list when nothing had. `clean` takes secrets out of
 * what is kept.
 */
export async function putBack(
  before: Photograph,
  aside: string,
  clean: (text: string) => string = (text) => text,
): Promise<string[]> {
  const { project } = before;
  const changed = new Set<string>();
  // One change can hide another one, such as a new entry in .gitignore. So it looks until all is well.
  for (let round = 0; round < 5; round++) {
    const now = await photograph(project);
    const names = [...new Set([...before.files.keys(), ...now.files.keys()])].filter(
      (name) => !sameFile(before.files.get(name), now.files.get(name)),
    );
    const refs = [...new Set([...before.names.keys(), ...now.names.keys()])].filter(
      (name) => before.names.get(name) !== now.names.get(name),
    );
    const other = [
      ...refs,
      ...(before.head === now.head ? [] : ['the checked out branch']),
      ...(before.staged === now.staged ? [] : ['what is staged']),
    ];
    if (names.length + other.length === 0) return [...changed];
    for (const name of [...names, ...other]) changed.add(name);

    for (const name of names) {
      const file = now.files.get(name);
      if (!file) continue;
      const kept = join(aside, name);
      mkdirSync(dirname(kept), { recursive: true });
      if (file.kind === 'link') writeFileSync(kept, readlinkSync(join(project, name)));
      else {
        const bytes = readFileSync(join(project, name));
        const cleaned = clean(bytes.toString());
        writeFileSync(kept, cleaned === bytes.toString() ? bytes : cleaned);
      }
    }
    // First everything goes away that is new, because a file can stand where a folder was.
    for (const name of names) if (!before.files.has(name)) remove(project, name);
    for (const name of names) {
      const file = before.files.get(name);
      if (file) await write(project, name, file);
    }
    for (const name of refs) {
      const commit = before.names.get(name);
      await git(project, ['update-ref', ...(commit === undefined ? ['-d', name] : [name, commit])]);
    }
    if (before.head !== now.head)
      await (before.head.startsWith('refs/')
        ? git(project, ['symbolic-ref', 'HEAD', before.head])
        : git(project, ['update-ref', '--no-deref', 'HEAD', before.head]));
    if (before.staged !== now.staged) {
      const file = await indexFile(project);
      // A new repository has none until something is staged for the first time.
      if (before.index) writeFileSync(file, before.index);
      else rmSync(file, { force: true });
    }
  }
  throw new Problem(
    `A session that may only read changed ${project}, and it could not be put back: ${[...changed].join(', ')}`,
    `Look at the project with "git status". What the session wrote is in ${aside}.`,
  );
}
