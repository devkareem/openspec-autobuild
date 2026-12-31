// The few questions that only Git can answer. Everything else about a repository is ordinary files.
import { execFile } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Problem } from '../messages/index.js';
import { findOnPath, LONGEST } from '../programs/index.js';

/** With these, somebody who starts this program from a hook of Git would point it to another repository. */
const OF_ANOTHER =
  /^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|NAMESPACE|PREFIX)$/i;

interface Question {
  env?: Record<string, string>;
  /** What Git gets to read. */
  input?: string;
  /** Another exit code than zero that is an ordinary answer. */
  alsoFine?: number;
}

/**
 * Asks Git, with exact bytes in both directions. No question may change something or start a program that a
 * repository names. So nothing here lets Git compare the content of files, because it starts filters for
 * that and writes its index. And it does not download what a partial clone has left out.
 */
export function git(
  folder: string,
  args: string[],
  { env = {}, input = '', alsoFine = 0 }: Question = {},
): Promise<Buffer> {
  const file = findOnPath('git');
  if (file === undefined)
    throw new Problem(
      'Git was not found on this computer.',
      'Install it from https://git-scm.com.',
    );
  const own = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !OF_ANOTHER.test(name)),
  );
  return new Promise((resolve, reject) => {
    const { stdin } = execFile(
      file,
      ['-c', 'core.fsmonitor=false', ...args],
      {
        ...{ cwd: folder, encoding: 'buffer', maxBuffer: 1 << 30, windowsHide: true },
        env: { ...own, GIT_NO_LAZY_FETCH: '1', ...env },
        ...{ timeout: LONGEST, killSignal: 'SIGKILL' },
      },
      (error, out, err) => {
        if (error?.killed && typeof error.code !== 'string')
          reject(new Error('Git gave no answer for some minutes.'));
        else if (error && error.code !== alsoFine)
          reject(new Error(err.toString().trim() || error.message));
        else resolve(out);
      },
    );
    // It can end before it has read everything. How it ended says if that was a failure.
    stdin?.on('error', () => undefined);
    stdin?.end(input, 'latin1');
  });
}

function isInRepository(folder: string): boolean {
  for (let at = resolve(folder); ; at = dirname(at)) {
    if (existsSync(join(at, '.git'))) return true;
    if (dirname(at) === at) return false;
  }
}

/**
 * The project that this folder is in, as a full path without links. All of its repository has to be in
 * there. Several worktrees share one, and then nobody can tell who changed something in it.
 */
export async function projectOf(folder: string): Promise<string> {
  let project: string;
  try {
    const top = (await git(folder, ['rev-parse', '--show-toplevel'])).toString();
    project = realpathSync.native(top.replace(/\n$/, ''));
  } catch (error) {
    if (error instanceof Problem) throw error;
    if (!isInRepository(folder))
      throw new Problem(
        `The folder ${folder} is not in a Git repository, so nobody could tell what a session changes there.`,
        'Start in a folder with a Git repository.',
      );
    throw cannotTell(folder, error);
  }
  const place = join(project, '.git');
  const worktrees = join(place, 'worktrees');
  const isAlone =
    lstatSync(place).isDirectory() && !(existsSync(worktrees) && readdirSync(worktrees).length);
  if (!isAlone)
    throw new Problem(
      `The project ${project} shares its Git repository with another folder, such as a worktree. A session that may only read could change what belongs to the other one, and nobody could tell who did it.`,
      'Use a copy with a repository of its own, which "git clone --no-hardlinks" makes. "git worktree list" shows the other folders, and "git worktree prune" forgets those that are gone.',
    );
  return project;
}

export function cannotTell(project: string, error: unknown): Problem {
  const why = error instanceof Error ? error.message : String(error);
  // Such as a file that nobody may read, or a full disk.
  const isOfSystem = typeof (error as NodeJS.ErrnoException).code === 'string';
  return new Problem(
    `Nobody can tell the state of ${project}: ${why}`,
    isOfSystem
      ? 'Make sure that all files can be read, and that there is room on the disk. Then start the run again.'
      : 'Run "git status" in that folder, and do what it says. When it works, start the run again.',
  );
}

const namesFrom = (text: Buffer) => text.toString('latin1').split('\0').filter(Boolean);

/**
 * What Git ignores in the repository in this folder, with each byte of a name as one letter. A folder
 * that is ignored as a whole stands for everything in it.
 */
export async function ignoredIn(repository: string): Promise<string[]> {
  const list = ['--others', '--ignored', '--exclude-standard', '--directory'];
  const names = namesFrom(await git(repository, ['ls-files', '-z', ...list]));
  // It also names folders in which everything is ignored, although no rule ignores the folder itself. With
  // the "/" at their end, the rules inside of a folder would decide about the folder too.
  const [folders, files] = [true, false].map((isFolder) =>
    names.filter((name) => name.endsWith('/') === isFolder).map((name) => name.replace(/\/$/, '')),
  ) as [string[], string[]];
  if (folders.length === 0) return files;
  const byRule = ['check-ignore', '-z', '--stdin', '--no-index'];
  const input = folders.join('\0');
  return [...files, ...namesFrom(await git(repository, byRule, { input, alsoFine: 1 }))];
}

/**
 * Git writes its index anew when somebody only looks. If two of them say the same, only Git can tell. It
 * needs the folder of a repository for that, but not one of the project, which a session can have changed.
 */
export async function isSameIndex(place: string, one: string, other: string): Promise<boolean> {
  const read = (file: string) =>
    git(place, ['ls-files', '--stage', '-v', '-z'], {
      env: { GIT_DIR: place, GIT_WORK_TREE: place, GIT_INDEX_FILE: file },
    });
  try {
    const [a, b] = await Promise.all([read(one), read(other)]);
    return a.equals(b);
  } catch {
    return false;
  }
}
