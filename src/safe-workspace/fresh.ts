// A copy of the project in which something is only tried, such as its tests before a run begins. Nobody ever keeps
// anything in it. So whatever happens there, afterward all of it is thrown away, and nothing has to be undone.
import { existsSync, mkdirSync } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import { dirname, join, posix, relative } from 'node:path';
import { Problem } from '../messages/index.js';
import {
  allowChanges,
  checkRoom,
  clone,
  patiently,
  real,
  reallyFreeIn,
  repositoryOf,
} from './copy.js';
import { askGit, git, names } from './git.js';
import { checkFiles, passOn } from './passed-on.js';

/**
 * Makes it from the last commit, as a run does, and gives back where to work in it. It also gets these ignored files
 * of the person. One that is there already is taken as it is, so that an interrupted session can go on in it.
 */
export async function freshCopy(
  project: string,
  folder: string,
  files: readonly string[] = [],
): Promise<string> {
  const repository = await repositoryOf(project);
  const inside = relative(real(repository), real(project));
  if (existsSync(folder)) return join(folder, inside);
  await checkFiles(project, files);
  const parent = dirname(folder);
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  await checkRoom(repository, parent, reallyFreeIn(parent), 'Make room there, and try again.');
  // It has this name until it is whole.
  const part = `${folder}-part`;
  await throwAway(part);
  try {
    await clone(repository, part, 'tried');
    if (!existsSync(join(part, inside)))
      throw new Problem(
        `Your last commit does not have the folder ${inside}, where the project is.`,
        'Commit it, and try again.',
      );
    await passOn(project, { folder: part, workIn: join(part, inside) }, files);
    await patiently(() => rename(part, folder));
  } catch (error) {
    // Files of the person can be in it already, such as their .env.
    await throwAway(part);
    throw error;
  }
  return join(folder, inside);
}

/** False when somebody uses it or may not remove it. Then it can only be named. Nothing behind a link is touched. */
export async function throwAway(folder: string): Promise<boolean> {
  try {
    if (!existsSync(folder)) return true;
    allowChanges(folder);
    await patiently(() => rm(folder, { recursive: true, force: true }));
    return true;
  } catch {
    return false;
  }
}

/** A file as it is in the last commit. Undefined when it is not in there. */
export async function lastCommit(project: string, file: string): Promise<string | undefined> {
  const { code, out } = await askGit(project, ['show', `HEAD:./${file}`]);
  return code === 0 ? out : undefined;
}

/**
 * Every file of the last commit by its path from the project on, such as "src/a.ts" or "../other/b.ts", with what it
 * is then. Two commits with the same answer have the same files.
 */
export async function filesOfCommit(project: string): Promise<Map<string, string>> {
  const prefix = (await git(project, ['rev-parse', '--show-prefix'])).replace(/\n$/, '');
  const all = names(await git(project, ['ls-tree', '-r', '-z', '--full-tree', 'HEAD']));
  return new Map(
    all.map((entry) => {
      const tab = entry.indexOf('\t');
      return [posix.relative(prefix, entry.slice(tab + 1)), entry.slice(0, tab)];
    }),
  );
}
