// Starts Git, for the copy of a run and in the repository of the person.
import { Problem } from '../messages/index.js';
import {
  findOnPath,
  LONGEST,
  run,
  whyItFailed,
  withoutRepository,
  type Answer,
} from '../programs/index.js';

/** A copy of a large project takes long, and nobody waits for it at the screen. */
export const LONG = 12 * LONGEST;

/**
 * Git without what this terminal says about another repository. A question changes nothing in the repository of
 * the person: Git would write its index anew, start a watcher of files, or tidy up in the background.
 */
export function askGit(
  folder: string,
  args: readonly string[],
  { longest = LONGEST } = {},
): Promise<Answer> {
  const git = findOnPath('git');
  if (git === undefined)
    throw new Problem(
      'Git was not found on this computer, and a run needs it to make a copy of your project.',
      'Install it from https://git-scm.com, and try again.',
    );
  const quiet = ['core.fsmonitor=false', 'gc.auto=0', 'maintenance.auto=false'];
  return run(git, [...quiet.flatMap((one) => ['-c', one]), ...args], {
    ...{ cwd: folder, longest },
    env: { ...withoutRepository(process.env), LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0' },
  });
}

/** What Git answers. A `Problem` has its reason, in its own words. */
export async function git(
  folder: string,
  args: readonly string[],
  how?: { longest?: number },
): Promise<string> {
  const answer = await askGit(folder, args, how);
  if (answer.code === 0) return answer.out;
  throw new Problem(
    `Git could not do its part in ${folder}: ${whyItFailed(answer).replace(/^(fatal|error): /, '')}`,
    'Run "git status" in that folder. When Git works there, and there is room on the disk, try again.',
  );
}

export const lines = (text: string) => text.split('\n').filter(Boolean);
/** For answers in which a name can have any letter. */
export const names = (text: string) => text.split('\0').filter(Boolean);

/**
 * For each `git fetch` and `git pull` from a copy. Otherwise Git also looks for commits of submodules, where they
 * came from, and fails when a session has made them. And it brings every tag that leads to one of the commits.
 */
export const ONLY_THIS = ['--no-tags', '--no-recurse-submodules'];

/** For a command that a person types. Outside of Windows, every shell leaves such a text as it is. */
export const typed = (path: string) =>
  process.platform === 'win32'
    ? `"${path.replaceAll('\\', '/')}"`
    : `'${path.replaceAll("'", `'\\''`)}'`;

/**
 * Every file that is not committed, also a new one. A folder with only new files stands for all of them, and a
 * submodule for everything in it.
 */
export async function notCommitted(folder: string): Promise<string[]> {
  const args = ['status', '--porcelain', '-z', '--no-renames', '--untracked-files=normal'];
  return names(await git(folder, [...args, '--ignore-submodules=none'])).map((line) =>
    line.slice(3),
  );
}
