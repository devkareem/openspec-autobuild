import { spawnSync } from 'node:child_process';
import { oneLine, Problem } from '../../src/messages/index.ts';
import { findOnPath } from '../../src/programs/index.ts';

/** The branch that only changes through a proposed change. */
export const MAIN = 'main';

/** A problem with a list, or with the words of Git, below its first line. Those are safe to show already. */
export class LongProblem extends Problem {
  readonly lines: readonly string[];

  constructor(message: string, lines: readonly string[], next: string) {
    super(message, next);
    this.lines = lines;
  }
}

/** An address can hold a name and a password. Those are never shown. */
export const withoutSignIn = (address: string) => address.replace(/\/\/[^/@]*@/, '//');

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
  if (status !== 0 && !allow.includes(status ?? -1)) {
    const command = args.find((arg, index) => !arg.startsWith('-') && args[index - 1] !== '-c');
    const said = (error?.message ?? stderr.toString('utf8'))
      .split('\n')
      .filter((line) => line.trim())
      .map((line) => `  ${oneLine(withoutSignIn(line.trimEnd()))}`);
    // Nobody here knows better than Git what is wrong. So its words are shown, and nothing is guessed.
    throw new LongProblem(
      `Git could not do "git ${command ?? ''}" in ${folder}. It ${said.length ? 'says:' : `ended with the code ${status ?? 'unknown'}, and said nothing.`}`,
      said,
      'Repair what Git says there, and try again.',
    );
  }
  return stdout;
}

export const git = (...all: Parameters<typeof gitBytes>) =>
  gitBytes(...all)
    .toString('utf8')
    .trimEnd();

/** The top folder of the repository that a folder belongs to. */
export const topOf = (folder: string) => git(folder, ['rev-parse', '--show-toplevel']);

/** The full id of a commit, or an empty text when there is none of that name. */
export const commitOf = (folder: string, name: string) =>
  git(folder, ['rev-parse', '--verify', '--quiet', `${name}^{commit}`], { allow: [1, 128] });
