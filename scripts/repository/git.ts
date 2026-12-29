import { spawnSync } from 'node:child_process';
import { Problem } from '../../src/messages/index.ts';
import { findOnPath, whyItFailed } from '../../src/programs/index.ts';

/** The branch that only changes through a proposed change. */
export const MAIN = 'main';

/** Git did not do something. `said` is everything that it printed about it. */
export class GitProblem extends Problem {
  readonly said: string;

  constructor(message: string, next: string, said: string) {
    super(message, next);
    this.said = said;
  }
}

/** What Git answers, as bytes. `allow` are exit codes that are an answer and not a failure. */
export function gitBytes(
  folder: string,
  args: readonly string[],
  {
    input,
    allow = [],
    env = {},
  }: { input?: string; allow?: number[]; env?: NodeJS.ProcessEnv } = {},
): Buffer {
  const file = findOnPath('git');
  if (file === undefined)
    throw new Problem(
      'Git was not found on this computer.',
      'Install Git from https://git-scm.com, and try again.',
    );
  // Replaced objects would show another history than the one that is pushed.
  const { status, stdout, stderr, error } = spawnSync(file, ['--no-replace-objects', ...args], {
    cwd: folder,
    env: { ...process.env, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0', ...env },
    maxBuffer: Infinity,
    windowsHide: true,
    ...(input === undefined ? {} : { input }),
  });
  if (error) throw error;
  if (status !== 0 && !allow.includes(status ?? -1)) {
    const said = stderr.toString('utf8');
    const why = whyItFailed({ code: status, out: '', err: said });
    const command = args.find((arg, index) => !arg.startsWith('-') && args[index - 1] !== '-c');
    throw new GitProblem(
      `Git could not do "git ${command ?? ''}" in ${folder}: ${why.replace(/^fatal: /, '')}`,
      'Run "git status" in that folder. Git says there what is wrong.',
      said,
    );
  }
  return stdout;
}

export const git = (...all: Parameters<typeof gitBytes>) =>
  gitBytes(...all)
    .toString('utf8')
    .trimEnd();

/** An address can hold a name and a password. Those are never shown. */
export const withoutSignIn = (address: string) => address.replace(/\/\/[^/@]*@/, '//');

/** The account and the name in an address of GitHub, in one of the forms that Git takes. */
export const ofGitHub = (address: string) =>
  /^(?:https:\/\/(?:[^/@]+@)?github\.com\/|(?:ssh:\/\/)?git@(?:ssh\.)?github\.com(?::443)?[:/])([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(
    address,
  );

/** The top folder of the repository that a folder belongs to. */
export const topOf = (folder: string) => git(folder, ['rev-parse', '--show-toplevel']);

/** The full id of a commit, or an empty text when there is none of that name. */
export const commitOf = (folder: string, name: string) =>
  git(folder, ['rev-parse', '--verify', '--quiet', `${name}^{commit}`], { allow: [1, 128] });
