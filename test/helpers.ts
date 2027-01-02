// Sample projects in the system's temporary folder, and a way to start the compiled program in them.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { findOnPath, run, type Answer } from '../src/programs/index.js';

export const root = resolve(import.meta.dirname, '..');
const windows = process.platform === 'win32';

/** The two versions of OpenSpec that every answer is tested with. */
export const versions = {
  oldest: join(root, 'node_modules/openspec-oldest'),
  tested: join(root, 'node_modules/@fission-ai/openspec'),
};

export const put = (file: string, text: string | Buffer) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};

/** A new empty folder. test/build.ts makes the place for all of them and removes it at the end. */
export function newFolder(name = 'project'): string {
  const place = process.env.AUTOBUILD_TEST_FOLDER;
  if (!place) throw new Error('test/build.ts did not run.');
  const folder = join(mkdtempSync(join(place, 't-')), name);
  mkdirSync(folder);
  return folder;
}

/** Git with a name of its own. It never reads or changes the settings of the person. */
export const git = (folder: string, ...args: string[]) =>
  execFileSync(
    'git',
    ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'gc.auto=0', ...args],
    { cwd: folder, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );

export function commitAll(folder: string): void {
  git(folder, 'init', '--quiet', '-b', 'main');
  git(folder, 'add', '-A');
  git(folder, 'commit', '--quiet', '--allow-empty', '-m', 'start');
}

/** Puts a script into the project in the place of its own OpenSpec. */
export function installScript(folder: string, version: string, script: string): void {
  const place = join(folder, 'node_modules/@fission-ai/openspec');
  put(
    join(place, 'package.json'),
    JSON.stringify({ version, type: 'module', bin: { openspec: './start.js' } }),
  );
  put(join(place, 'start.js'), script);
}

export const startOf = (place: string) => pathToFileURL(join(place, 'bin/openspec.js')).href;

/** Gives the project an OpenSpec of its own that starts the real one. */
export const installOpenSpec = (folder: string, place = versions.tested) => {
  installScript(folder, 'real', `import ${JSON.stringify(startOf(place))};\n`);
};

/** Node's own cpSync loses characters such as 計 in the path on Windows. */
export function copy(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const [source, target] = [join(from, entry.name), join(to, entry.name)];
    if (entry.isDirectory()) copy(source, target);
    else copyFileSync(source, target);
  }
}

/** In a program of its own, see below. */
const COPY = `
  const { copyFileSync, mkdirSync, readdirSync } = require('node:fs');
  const { join } = require('node:path');
  const copy = (from, to) => {
    mkdirSync(to, { recursive: true });
    for (const entry of readdirSync(from, { withFileTypes: true })) {
      const [source, target] = [join(from, entry.name), join(to, entry.name)];
      if (entry.isDirectory()) copy(source, target);
      else copyFileSync(source, target);
    }
  };
  copy(process.argv[1], process.argv[2]);`;

/**
 * What is on the disk when the program that works on a run ends in this moment. It is a copy, because the
 * system does not let go of the real one as long as that program is there, and here it is the test itself. So
 * nothing in it changes while it is copied.
 * Another program makes it: on Linux, a program loses the lock of a file when it closes that file once more.
 */
export function asAfterACrash(run: string): string {
  const left = join(newFolder('run'), 'sessions');
  execFileSync(process.execPath, ['-e', COPY, run, left], { stdio: 'inherit' });
  return left;
}

export type Sample = 'empty' | 'three-changes' | 'invalid-change' | 'all-archived';

/** A copy of a sample project, with its own OpenSpec and one commit. */
export function sample(
  name: Sample,
  { folder = newFolder(), openspec = versions.tested, commit = true } = {},
): string {
  copy(join(root, 'test/samples', name), folder);
  put(join(folder, '.gitignore'), 'node_modules/\n');
  if (openspec) installOpenSpec(folder, openspec);
  if (commit) commitAll(folder);
  return folder;
}

/** A folder for PATH with one program that starts a script with Node, the way npm installs programs. */
export function programFolder(name: string, script: string): string {
  const folder = newFolder('a folder for programs');
  const file = join(folder, `${name}.mjs`);
  put(file, script);
  if (windows) put(join(folder, `${name}.cmd`), `@"${process.execPath}" "${file}" %*\r\n`);
  else put(join(folder, name), `#!/bin/sh\nexec "${process.execPath}" "${file}" "$@"\n`);
  if (!windows) chmodSync(join(folder, name), 0o755);
  return folder;
}

/** A folder for PATH with the real Git and nothing else. */
export function gitFolder(): string {
  const real = findOnPath('git');
  if (!real) throw new Error('The tests need Git.');
  const folder = newFolder('only Git');
  if (windows) put(join(folder, 'git.cmd'), `@"${real}" %*\r\n`);
  else put(join(folder, 'git'), `#!/bin/sh\nexec "${real}" "$@"\n`);
  if (!windows) chmodSync(join(folder, 'git'), 0o755);
  return folder;
}

/**
 * With the folder of `sh`. Git needs it to clone and to fetch from a folder, and one of the two that come with
 * Git for Windows does not find it by itself. docs/FACTS.md says more.
 */
export const withShell = (path: readonly string[]) => [
  ...path,
  ...[findOnPath('sh')].flatMap((file) => (file === undefined ? [] : [dirname(file)])),
];

/** The real OpenSpec as a program of the computer. */
export const openspecFolder = (place = versions.tested) =>
  programFolder('openspec', `import ${JSON.stringify(startOf(place))};\n`);

/** Starts the compiled program. PATH has only Git, unless the test names other folders. */
export function start(
  folder: string,
  args: string[],
  path = [gitFolder()],
  more: NodeJS.ProcessEnv = {},
): Promise<Answer> {
  const env = {
    ...Object.fromEntries(
      Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PATH'),
    ),
    ...more,
  };
  return run(process.execPath, [join(root, 'dist/cli/index.js'), ...args], {
    cwd: folder,
    env: { ...env, PATH: path.join(delimiter) },
  });
}

/** Everything about the files of a folder that a program could change, also in .git. */
export function photograph(folder: string): Record<string, string> {
  const all: Record<string, string> = {};
  const look = (path: string) => {
    const about = lstatSync(path, { bigint: true });
    const content = about.isFile()
      ? createHash('sha256').update(readFileSync(path)).digest('hex')
      : '';
    all[path] = [about.mode, about.size, about.mtimeNs, about.ctimeNs, content].join(' ');
    if (about.isDirectory()) for (const name of readdirSync(path)) look(join(path, name));
  };
  look(folder);
  return all;
}
