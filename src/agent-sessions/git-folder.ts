// What a repository keeps for itself and a session could change: its settings, its hooks, and its stashes.
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { git, textFrom } from './git.js';

/** The exact content of a file, and if it can be started. */
export interface InnerFile {
  path: string;
  bytes: Buffer;
  mode: number;
}

/** Where a repository keeps things. A second worktree has a folder of its own and shares the other. */
export interface GitFolders {
  own: string;
  shared: string;
  /** The file that knows what is staged. */
  index: string;
}

export async function foldersOf(project: string): Promise<GitFolders> {
  const asked = [['--absolute-git-dir'], ['--git-common-dir'], ['--git-path', 'index']];
  const all = (await textFrom(project, ['rev-parse', ...asked.flat()])).split('\n');
  // A name can hold a line break. Then the answers cannot be told apart, and each needs its own question.
  const isClear = all.length === asked.length;
  const answers = isClear
    ? all
    : await Promise.all(asked.map((one) => textFrom(project, ['rev-parse', ...one])));
  // Git gives a full path only when the place is somewhere else than in the project.
  const [own = '', shared = '', index = ''] = answers.map((path) => resolve(project, path));
  return { own, shared, index };
}

const SHARED = ['config', 'info/exclude', 'info/attributes'];
const OWN = ['config.worktree'];

/** The settings and the hooks, by their names inside of the folder of Git. */
export function innerFiles({ own, shared }: GitFolders): Map<string, InnerFile> {
  let hooks: string[] = [];
  try {
    hooks = readdirSync(join(shared, 'hooks')).map((name) => `hooks/${name}`);
  } catch {
    // It has no such folder.
  }
  const paths = [
    ...[...SHARED, ...hooks].map((name) => [name, join(shared, name)] as const),
    ...OWN.map((name) => [name, join(own, name)] as const),
  ];
  const found = new Map<string, InnerFile>();
  for (const [name, path] of paths) {
    const about = statSync(path, { throwIfNoEntry: false });
    if (about?.isFile()) found.set(name, { path, bytes: readFileSync(path), mode: about.mode });
  }
  return found;
}

export const isSameInner = (a?: InnerFile, b?: InnerFile) =>
  a === undefined || b === undefined ? a === b : a.mode === b.mode && a.bytes.equals(b.bytes);

export function putInnerBack(path: string, before: InnerFile | undefined): void {
  rmSync(path, { force: true });
  if (!before) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, before.bytes, { mode: before.mode });
}

/** Branches that are checked out in other worktrees. Whoever works there moves them, and not the session. */
export async function branchesElsewhere(project: string, here: string): Promise<Set<string>> {
  const lines = (await textFrom(project, ['worktree', 'list', '--porcelain'])).split('\n');
  const branches = lines.flatMap((line) => /^branch (.*)$/.exec(line)?.[1] ?? []);
  return new Set(branches.filter((branch) => branch !== here));
}

/** Splits the parts of one entry. No name or message can hold this sign. */
const PART = '\u001f';

/** All stashes, the newest first, each with its commit, who made it, when, and its message. */
export async function stashesOf(project: string): Promise<string[]> {
  const format = ['%H', '%gn', '%ge', '%gd', '%gs'].join('%x1f');
  const args = ['stash', 'list', '--date=raw', `--format=${format}`];
  const text = await textFrom(project, ['-c', 'log.showSignature=false', ...args]);
  return text.split('\n').filter(Boolean);
}

/** Makes the list of stashes exactly this one, also with its times. The commits are still there. */
export async function putStashesBack(project: string, stashes: readonly string[]): Promise<void> {
  if ((await stashesOf(project)).length) await git(project, ['stash', 'clear']);
  for (const stash of stashes.toReversed()) {
    const [commit = '', name = '', mail = '', place = '', message = ''] = stash.split(PART);
    await git(project, ['stash', 'store', '--message', message, commit], {
      env: {
        GIT_COMMITTER_NAME: name || 'unknown',
        GIT_COMMITTER_EMAIL: mail || 'unknown',
        GIT_COMMITTER_DATE: /\{(.*)\}/.exec(place)?.[1] ?? '',
      },
    });
  }
}
