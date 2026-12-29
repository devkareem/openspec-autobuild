// Small copies of this repository in the temporary folder, with a folder that plays the remote.
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  copy,
  git,
  gitFolder,
  newFolder,
  programFolder,
  put,
  root,
} from '../../../test/helpers.js';
import { findOnPath, run, type Answer } from '../../../src/programs/index.js';
import type { State } from './gh.js';

const windows = process.platform === 'win32';
export const GIT = findOnPath('git') ?? '';

/** Only Git, and nothing else that this computer has. */
const onlyGit = () => (windows ? dirname(GIT) : gitFolder());

/** Git for Windows brings its own shell. Without one in PATH it crashes at a hook. */
const shell = () =>
  windows ? [resolve(git(root, '--exec-path').trim(), '../../../usr/bin')] : ['/usr/bin', '/bin'];

/** What a hook needs: Node, Git, and a shell with the small programs of the system. */
export const forHooks = () => [dirname(process.execPath), dirname(GIT), ...shell()];

function environment(path: readonly string[], more: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const rest = Object.entries(process.env).filter(
    ([key]) => !/^(?:path|gh_.*|github_.*)$/i.test(key),
  );
  return { ...Object.fromEntries(rest), ...more, PATH: path.join(delimiter) };
}

/** Makes something once for each test file, because that starts many programs. */
function once<T>(make: () => T): () => T {
  let made: { it: T } | undefined;
  return () => (made ??= { it: make() }).it;
}

const NAME = 'my copy (é) & more';

const start = once(() => {
  const folder = newFolder(NAME);
  for (const part of ['.githooks', '.github', 'scripts/repository', 'src/messages', 'src/programs'])
    copy(join(root, part), join(folder, part));
  // The tests hold made-up private things, and the search would find them.
  rmSync(join(folder, 'scripts/repository/testing'), { recursive: true });
  for (const part of ['scripts/repository', 'src/programs'])
    for (const name of readdirSync(join(folder, part)))
      if (name.endsWith('.test.ts')) rmSync(join(folder, part, name));
  for (const file of ['.gitignore', 'package.json'])
    put(join(folder, file), readFileSync(join(root, file), 'utf8'));
  git(folder, 'init', '--quiet', '-b', 'main');
  git(folder, 'config', 'user.name', 'Test');
  git(folder, 'config', 'user.email', 'test@example.com');
  git(folder, 'config', 'gc.auto', '0');
  git(folder, 'add', '-A');
  // The repository has this mark too. Without it, Git on Linux and macOS passes over the hook.
  git(folder, 'update-index', '--chmod=+x', '.githooks/pre-push');
  git(folder, 'commit', '--quiet', '-m', 'Start');
  // One file instead of one for each object, because every test copies this.
  git(folder, 'repack', '-a', '-d', '--quiet');
  return folder;
});

/** A repository with the scripts, the hook and the settings, one commit, and an empty list of names. */
export function project({ names = '' }: { names?: string | null } = {}): string {
  const folder = newFolder(NAME);
  copy(start(), folder);
  if (names !== null) put(join(folder, '.autobuild/private-names.txt'), names);
  return folder;
}

const startWithSearch = once(async () => {
  const folder = project({ names: null });
  const remote = connected(folder);
  const { code, err } = await script(folder, 'hook.ts');
  if (code !== 0) throw new Error(`The search was not turned on: ${err}`);
  git(folder, 'switch', '--quiet', '-c', 'work');
  return { folder, remote };
});

/** The same with the search turned on, on a branch of its own, and a remote that has the main branch. */
export async function withSearch(names: string | null) {
  const made = await startWithSearch();
  const folder = newFolder(NAME);
  const remote = newFolder('remote');
  copy(made.folder, folder);
  copy(made.remote, remote);
  git(folder, 'config', 'remote.origin.url', remote);
  if (names !== null) put(join(folder, '.autobuild/private-names.txt'), names);
  return { folder, remote };
}

export function commit(
  folder: string,
  message: string,
  files: Record<string, string> = {},
): string {
  for (const [path, text] of Object.entries(files)) put(join(folder, path), text);
  git(folder, 'add', '-A');
  git(folder, 'commit', '--quiet', '--allow-empty', '-m', message);
  return git(folder, 'rev-parse', 'HEAD').trim();
}

/** An empty Git repository that plays the one on GitHub. */
export function emptyRemote(): string {
  const folder = newFolder('remote');
  git(folder, 'init', '--quiet', '--bare', '-b', 'main');
  return folder;
}

/** A remote that has the main branch already, the way it is after the first push. */
export function connected(folder: string): string {
  const remote = emptyRemote();
  git(folder, 'remote', 'add', 'origin', remote);
  git(folder, 'push', '--quiet', '--no-verify', 'origin', 'main');
  return remote;
}

export const script = (
  folder: string,
  name: string,
  args: string[] = [],
  {
    path = [onlyGit()],
    input,
    env = {},
  }: { path?: string[]; input?: string; env?: NodeJS.ProcessEnv } = {},
): Promise<Answer> =>
  run(process.execPath, [join(folder, 'scripts/repository', name), ...args], {
    cwd: folder,
    env: environment(path, env),
    ...(input === undefined ? {} : { input }),
  });

/** A push the way a person does it, with the hooks that are turned on. */
export const push = (folder: string, ...args: string[]): Promise<Answer> =>
  run(GIT, ['push', ...args], { cwd: folder, env: environment(forHooks(), {}) });

export const branchesOf = (remote: string) =>
  git(remote, 'for-each-ref', '--format=%(refname)').split('\n').filter(Boolean);

interface Call {
  method: string;
  path: string;
  body: Record<string, unknown>;
}

/** What a person types, or what happens before that while the question is open. */
type TypedAnswer = string | (() => string | Promise<string>);

/** A GitHub that is played by ./gh.ts, with its state and everything it was asked. */
export class PlayedGitHub {
  readonly address = emptyRemote();
  readonly #folder = newFolder('played GitHub');
  readonly #program = programFolder(
    'gh',
    `import ${JSON.stringify(pathToFileURL(join(root, 'scripts/repository/testing/gh.ts')).href)};\n`,
  );

  constructor(state: Partial<State> = {}) {
    mkdirSync(this.#folder, { recursive: true });
    put(join(this.#folder, 'calls.jsonl'), '');
    this.#write({
      signedIn: true,
      plan: 'free',
      account: { login: 'octocat', id: 583231 },
      address: this.address,
      topics: [],
      actions: { enabled: true, allowed_actions: 'all', sha_pinning_required: false },
      workflows: { default_workflow_permissions: 'write', can_approve_pull_request_reviews: true },
      reports: false,
      ruleSets: [],
      ...state,
    });
  }

  readonly #write = (state: State) => {
    writeFileSync(join(this.#folder, 'state.json'), JSON.stringify(state));
  };

  get state(): State {
    return JSON.parse(readFileSync(join(this.#folder, 'state.json'), 'utf8')) as State;
  }

  /** Somebody changes something on the website. */
  byHand(change: (state: State) => void): void {
    const { state } = this;
    change(state);
    this.#write(state);
  }

  get calls(): Call[] {
    return readFileSync(join(this.#folder, 'calls.jsonl'), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Call);
  }

  /** Everything that was more than a question. */
  get changes(): Call[] {
    return this.calls.filter(({ method }) => method !== 'GET');
  }

  /**
   * The same like a person: each answer comes when its question stands there, and settings get only
   * Enter. What a function does happens while the question is open.
   */
  talk(folder: string, ...answers: (TypedAnswer | Record<string, TypedAnswer>)[]): Promise<Answer> {
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [join(folder, 'scripts/repository/set-up.ts')], {
        cwd: folder,
        env: environment([this.#program, ...forHooks()], { PLAYED_GITHUB: this.#folder }),
      });
      const text = { out: '', err: '' };
      const open = answers.filter((one) => typeof one !== 'object');
      const settings = Object.assign(
        {},
        ...answers.filter((one) => typeof one === 'object'),
      ) as Record<string, TypedAnswer>;
      child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
        text.out += chunk;
        // Only a question leaves the line open.
        if (!text.out.endsWith(': ')) return;
        const question = text.out.split('\n').at(-1)?.trim().slice(0, -1) ?? '';
        const answer = question.endsWith('Type "yes" to do it') ? open.shift() : settings[question];
        void Promise.resolve(typeof answer === 'function' ? answer() : (answer ?? '')).then(
          (typed) => child.stdin.write(`${typed}\n`),
          reject,
        );
      });
      child.stderr.setEncoding('utf8').on('data', (chunk: string) => (text.err += chunk));
      child.on('error', reject);
      child.on('close', (code) => {
        resolve({ code, ...text });
      });
    });
  }

  /** Starts the script with this GitHub, and types one answer on each line. */
  setUp(folder: string, ...answers: string[]): Promise<Answer> {
    return script(folder, 'set-up.ts', [], {
      path: [this.#program, ...forHooks()],
      input: answers.map((answer) => `${answer}\n`).join(''),
      env: { PLAYED_GITHUB: this.#folder },
    });
  }
}

export const settingsOf = (folder: string) =>
  JSON.parse(readFileSync(join(folder, '.github/repository.json'), 'utf8')) as Record<
    string,
    Record<string, unknown>
  >;

/** A repository on GitHub with all settings of the file, that waits for its first push. */
export function emptyOnGitHub(state: Partial<State> = {}): PlayedGitHub {
  const { name, repository, topics, actions, workflows } = settingsOf(root) as unknown as {
    name: string;
    repository: Record<string, unknown>;
    topics: string[];
    actions: Record<string, unknown>;
    workflows: Record<string, unknown>;
  };
  return new PlayedGitHub({
    repository: { ...repository, name, private: true },
    topics,
    actions,
    workflows,
    ...state,
  });
}

async function finish(plan: 'free' | 'pro') {
  const folder = project();
  const gitHub = new PlayedGitHub({ plan });
  const { code, err } = await gitHub.setUp(folder, 'yes', 'yes', 'yes', 'yes');
  if (code !== 0 || err) throw new Error(`The script for GitHub did not finish: ${err}`);
  return { folder, state: gitHub.state };
}

const finishes = { free: once(() => finish('free')), pro: once(() => finish('pro')) };

/** A project on GitHub after a yes to every step, with all settings that are possible there. */
export async function finished(plan: 'free' | 'pro' = 'free') {
  const { folder: made, state } = await finishes[plan]();
  const folder = newFolder(NAME);
  copy(made, folder);
  return { folder, gitHub: new PlayedGitHub(state) };
}

/** The push was stopped, and nothing arrived. */
export async function stopped(folder: string, remote: string, ...args: string[]) {
  const before = git(remote, 'for-each-ref');
  const { code, err } = await push(folder, ...(args.length ? args : ['origin', 'work']));
  if (code === 0 || git(remote, 'for-each-ref') !== before)
    throw new Error(`The push was not stopped: ${err}`);
  return err;
}

/** Runs the commands that CONTRIBUTING.md has below a heading, in a shell and as they stand there. */
export async function followGuide(folder: string, heading: string): Promise<void> {
  const guide = readFileSync(join(root, 'CONTRIBUTING.md'), 'utf8');
  const [, part = ''] = guide.split(`### ${heading}\n`);
  const [, commands] = /```bash\n([\s\S]+?)```/.exec(part.split('\n##')[0] ?? '') ?? [];
  if (!commands) throw new Error(`CONTRIBUTING.md has no commands below "${heading}".`);
  const file = windows ? join(shell()[0] ?? '', 'sh.exe') : '/bin/sh';
  const { code, err } = await run(file, ['-e', '-c', commands.replace(/^ +/gm, '')], {
    cwd: folder,
    env: environment(forHooks(), {}),
  });
  if (code !== 0) throw new Error(`The commands below "${heading}" do not work: ${err}`);
}
