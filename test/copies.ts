// Projects that a run makes a copy of, and what happens in such a copy.
import { execSync } from 'node:child_process';
import { basename, dirname, join } from 'node:path';
import { findOnPath } from '../src/programs/index.js';
import { asProblem, Problem } from '../src/messages/index.js';
import { makeCopy, removeCopy, type Copy } from '../src/safe-workspace/index.js';
import { commitAll, git, newFolder, put } from './helpers.js';
// Gives each test that comes near the folder of a run a home folder of its own.
import './planned.js';

export const nothing = { files: [], values: [] };

/** A project with one commit. */
export function newProject(files: Record<string, string> = {}): string {
  const project = newFolder();
  for (const [name, text] of Object.entries({ 'a.txt': 'one\n', ...files }))
    put(join(project, name), text);
  commitAll(project);
  return project;
}

export const copyOf = async (project: string) =>
  (await makeCopy({ project, agreed: nothing })).copy;

/** What the program says when it keeps the copy. */
export async function refusal(folder: string): Promise<Problem> {
  const problem = await removeCopy(folder).catch(asProblem);
  if (problem instanceof Problem) return problem;
  throw new Error('The copy is gone.');
}

/** Git stops in the middle of this, and the session ends there. */
export function stopIn(folder: string, ...args: string[]): void {
  try {
    git(folder, ...args);
  } catch {
    // It says so with its exit code.
  }
}

/** A person types the command of Git at the end of an advice, in the shell of this system. */
export function follow(next: string, project: string): void {
  const [, command] = /: (git .+)$/.exec(next) ?? [];
  if (command === undefined) throw new Error(`There is no command in this: ${next}`);
  execSync(command, { cwd: project, stdio: 'pipe' });
}

/** What a session and the program do in the copy for one change. Gives back the commit, as Git prints it. */
export function finish(copy: Copy, name: string): string {
  put(join(copy.workIn, `${name}.txt`), `${name}\n`);
  git(copy.folder, 'add', '-A');
  git(copy.folder, 'commit', '--quiet', '-m', `${name}: done`);
  return git(copy.folder, 'rev-parse', 'HEAD');
}

/**
 * With the folder of `sh`. Git needs it to clone and to fetch from a folder, and one of the two that come with
 * Git for Windows does not find it by itself. docs/FACTS.md says more.
 */
export const withShell = (path: readonly string[]) => [
  ...path,
  ...[findOnPath('sh')].flatMap((file) => (file === undefined ? [] : [dirname(file)])),
];

/** Every branch with its commit. */
export const branches = (folder: string) =>
  git(folder, 'for-each-ref', '--format=%(refname:short) %(objectname)', 'refs/heads');

/** Git may ask a folder for a submodule only when somebody allows it. */
export const add = ['-c', 'protocol.file.allow=always', 'submodule', '--quiet'];

/** Somebody else's. Without a file of its own, it could get the same first commit as a project. */
export const newLibrary = (name = 'lib') => newProject({ [`${name}.txt`]: `${name}\n` });

/** A project with a submodule in libs/one, and the repository where that comes from. */
export function withSubmodule() {
  const lib = newLibrary();
  const project = newProject();
  git(project, ...add, 'add', lib, 'libs/one');
  git(project, 'commit', '--quiet', '-m', 'with a submodule');
  return { lib, project };
}

/** What a tool does that makes a new part of a project. */
export function newRepository(folder: string): void {
  put(join(folder, 'page.txt'), 'page\n');
  git(folder, 'init', '--quiet');
  git(folder, 'add', '-A');
  git(folder, 'commit', '--quiet', '-m', `made in ${basename(folder)}`);
}
