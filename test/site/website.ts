// Copies of the repository in the temporary folder, in which the website is built. So a test can change a
// document or a spec, and nobody's own build of the website is touched.
import { copyFileSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { run, type Answer } from '../../src/programs/index.js';
import { copy, newFolder, put, root } from '../helpers.js';

export function website(): string {
  const folder = newFolder('website');
  for (const part of ['docs', 'openspec', 'site/src', 'site/checks', 'site/public'])
    copy(join(root, part), join(folder, part));
  for (const file of [
    'pnpm-workspace.yaml',
    'site/package.json',
    'site/astro.config.ts',
    'site/run.ts',
  ])
    copyFileSync(join(root, file), join(folder, file));
  // The packages are only read. On Windows, everybody may make a junction, and other links need rights.
  symlinkSync(join(root, 'site/node_modules'), join(folder, 'site/node_modules'), 'junction');
  return folder;
}

/** Builds the website of a copy with the command that a person uses. */
export const build = (folder: string): Promise<Answer> =>
  run(process.execPath, ['run.ts', 'build'], { cwd: join(folder, 'site') });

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
