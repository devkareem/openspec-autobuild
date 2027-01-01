// Brings the results of a run back into the repository of the person: the commits with Git, and what Git LFS
// keeps beside them.
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { Problem } from '../messages/index.js';
import { whyItFailed } from '../programs/index.js';
import type { Copy } from './copy.js';
import { askGit, git, lines, LONG, ONLY_THIS, typed } from './git.js';

/** Where Git LFS keeps the contents of large files, whether this repository uses it or not. */
async function placeOfContents(repository: string): Promise<string> {
  const ask = ['--git-dir=.', '--work-tree=.', 'config', '--get', 'lfs.storage'];
  const { out } = await askGit(repository, ask);
  return join(resolve(repository, out.replace(/\n$/, '') || 'lfs'), 'objects');
}

/**
 * With Git LFS, a commit only names large files, and `git fetch` leaves out what is in them. Each content has
 * its fingerprint as its name, so adding one changes nothing that is there.
 */
export async function bringContents({
  project,
  folder,
}: Pick<Copy, 'project' | 'folder'>): Promise<void> {
  const common = (await git(project, ['rev-parse', '--git-common-dir'])).replace(/\n$/, '');
  const from = await placeOfContents(join(folder, '.git'));
  const to = await placeOfContents(resolve(project, common));
  if (from === to || !existsSync(from)) return;
  for (const entry of readdirSync(from, { recursive: true, withFileTypes: true })) {
    const source = join(entry.parentPath, entry.name);
    const target = join(to, relative(from, source));
    if (!entry.isFile() || existsSync(target)) continue;
    // Git LFS has a folder for what is not complete yet.
    const part = join(to, '../tmp', entry.name);
    for (const file of [target, part]) mkdirSync(dirname(file), { recursive: true });
    copyFileSync(source, part);
    renameSync(part, target);
  }
}

export type Brought =
  | { isUpToDate: true }
  /** Nothing was changed. The person learns how to get the new state. */
  | { isUpToDate: false; message: string; next: string };

/**
 * Moves the branch of the run in the repository of the person to where it is in the copy, and touches nothing
 * else there. Git itself refuses that when the person works on this branch now, or when it has commits that the copy
 * does not build on.
 */
export async function bringBack(copy: Copy): Promise<Brought> {
  const { project, folder, branch } = copy;
  // First, so that the branch never names something that is not there.
  await bringContents(copy);
  const ref = `refs/heads/${branch}`;
  const only = ['--no-write-fetch-head', '--no-prune', ...ONLY_THIS];
  const args = ['fetch', '--quiet', ...only, '--', folder, `${ref}:${ref}`];
  const answer = await askGit(project, args, { longest: LONG });
  if (answer.code === 0) return { isUpToDate: true };
  const { code, out: now } = await askGit(project, ['rev-parse', '--verify', '--quiet', ref]);
  // Git refuses it on this branch also when there is nothing new.
  if (now !== '' && now === (await git(folder, ['rev-parse', ref]))) return { isUpToDate: true };

  // Nobody can tell if the person still needs a commit that a session has thrown away or written anew. So the branch
  // only ever moves forward, as Git itself wants it.
  const forward = ['merge-base', '--is-ancestor', now.trim(), ref];
  if (code === 0 && (await askGit(folder, forward)).code !== 0) {
    const newest = (await git(folder, ['rev-parse', ref])).slice(0, 8);
    return {
      isUpToDate: false,
      message: `The branch ${branch} has commits that the newest state of the run does not build on, so it was left alone.`,
      next: `They are yours, or a session has changed its own ones since. Get the newest state as a branch of its own with: git fetch ${ONLY_THIS.join(' ')} ${typed(folder)} ${branch}:${branch}-${newest}`,
    };
  }
  const places = lines(await git(project, ['worktree', 'list', '--porcelain']));
  if (places.includes(`branch ${ref}`))
    return {
      isUpToDate: false,
      message: `You are on the branch ${branch} now, so your files were left alone, and the newest results are only in the copy of the run.`,
      next: `Get them with: git pull --ff-only ${ONLY_THIS.join(' ')} ${typed(folder)} ${branch}`,
    };
  throw new Problem(
    `The results of the run could not be brought into ${project}: ${whyItFailed(answer).replace(/^(fatal|error): /, '')}`,
    'Run "git status" in that folder. When Git works there, and there is room on the disk, start the run again.',
  );
}
