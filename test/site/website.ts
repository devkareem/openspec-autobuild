// Copies of the repository in the temporary folder, in which the website is built. So a test can change a
// document or a spec, and nobody's own build of the website is touched.
import { spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { run, type Answer } from '../../src/programs/index.js';
import { copy, newFolder, put, root } from '../helpers.js';

/** The path at the end of its address, as it is published. */
export const PATH = '/openspec-autobuild/';

/** Without the path, so that a test can write "/docs/". */
export function website(path = '/'): string {
  // Windows gives the second copy of a folder such a name.
  const folder = newFolder('website (1)');
  for (const part of ['docs', 'openspec', 'site/src', 'site/checks', 'site/public'])
    copy(join(root, part), join(folder, part));
  for (const file of [
    'pnpm-workspace.yaml',
    'site/package.json',
    'site/astro.config.ts',
    'site/run.ts',
  ])
    copyFileSync(join(root, file), join(folder, file));
  // The packages are only read, because a build keeps its own things in site/.astro. On Windows, everybody may make a junction, and other links need rights.
  symlinkSync(join(root, 'site/node_modules'), join(folder, 'site/node_modules'), 'junction');
  if (path !== PATH) edit(folder, 'site/astro.config.ts', `base: '${PATH}'`, `base: '${path}'`);
  return folder;
}

/** What stands behind a command in package.json, such as "pnpm site:build". */
function behind(name: string): string[] {
  const { scripts } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>;
  };
  const [program, ...args] = scripts[name]?.split(' ') ?? [];
  if (program !== 'node') throw new Error(`"${name}" does not start Node.`);
  return args;
}

/** Vitest sets these for itself, and Astro would take them for its own settings. */
const env = Object.fromEntries(
  Object.entries(process.env).filter(
    ([name]) => !/^(?:BASE_URL|MODE|DEV|PROD|SSR|TEST|NODE_ENV|VITEST.*)$/.test(name),
  ),
);

/** Runs a command of the website in a copy, the way a person does. */
export const command = (folder: string, name: string): Promise<Answer> =>
  run(process.execPath, behind(name), { cwd: folder, env });

export const build = (folder: string) => command(folder, 'site:build');

/** Starts a command that goes on until it is stopped, and waits for its address. */
export async function start(folder: string, name: string) {
  const child: ChildProcess = spawn(process.execPath, behind(name), {
    cwd: folder,
    env,
    windowsHide: true,
  });
  const ended = new Promise<void>((done) =>
    child.once('close', () => {
      done();
    }),
  );
  const address = await new Promise<string>((found, failed) => {
    let said = '';
    for (const stream of [child.stdout, child.stderr])
      stream?.on('data', (text: Buffer) => {
        said += text.toString();
        // eslint-disable-next-line no-control-regex
        const url = /http:\/\/127\.0\.0\.1:\d+/.exec(said.replace(/\u001b\[\d*m/g, ''))?.[0];
        if (url) found(url);
      });
    void ended.then(() => {
      failed(new Error(`It ended and said: ${said}`));
    });
  });
  return {
    address,
    stop: async () => {
      child.kill();
      await ended;
    },
  };
}

export const dist = (folder: string) => join(folder, 'site/dist');

/** Changes a file of a copy. The old text has to be there, so that a test cannot change nothing. */
export function edit(folder: string, file: string, from: string, to: string): void {
  const text = readFileSync(join(folder, file), 'utf8');
  if (!text.includes(from)) throw new Error(`${file} has no "${from}".`);
  put(
    join(folder, file),
    text.replace(from, () => to),
  );
}

export const read = (folder: string, page: string) =>
  readFileSync(join(dist(folder), page), 'utf8');
