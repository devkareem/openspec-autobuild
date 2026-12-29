import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  gitFolder,
  installScript,
  openspecFolder,
  programFolder,
  sample,
  start,
  versions,
} from '../../test/helpers.js';

const versionOf = (place: string) =>
  (JSON.parse(readFileSync(join(place, 'package.json'), 'utf8')) as { version: string }).version;

const used = async (folder: string, path: string[]) => {
  const { out, err } = await start(folder, ['scan', '--json'], path);
  return out ? (JSON.parse(out) as { openspec?: object; error?: { message: string } }) : err;
};

it("prefers the project's own OpenSpec, also from a folder below", async () => {
  const folder = sample('three-changes', { openspec: versions.oldest });
  const below = join(folder, 'packages', 'app');
  mkdirSync(below, { recursive: true });
  for (const place of [folder, below])
    expect(await used(place, [openspecFolder(), gitFolder()])).toMatchObject({
      openspec: { version: versionOf(versions.oldest), from: 'project' },
    });
});

it('takes the one of the computer when the project has none', async () => {
  const folder = sample('three-changes', { openspec: '' });
  expect(await used(folder, [openspecFolder(), gitFolder()])).toMatchObject({
    openspec: { version: versionOf(versions.tested), from: 'computer' },
  });
});

it('does not start a program that only lies in the current folder', async () => {
  const folder = sample('three-changes', { openspec: '' });
  // A dot or nothing in PATH means the current folder.
  const answer = await used(folder, ['.', '', gitFolder()]);
  expect(answer).toMatchObject({
    error: { message: expect.stringContaining('was not found') as string },
  });
});

it('says why an OpenSpec does not start', async () => {
  const folder = sample('three-changes', { openspec: '' });
  const broken = programFolder('openspec', "throw new Error('The disk is full');\n");
  expect(await used(folder, [broken, gitFolder()])).toMatchObject({
    error: { message: expect.stringContaining('did not tell its version') as string },
  });
});

it('says when the OpenSpec of the project is only half installed', async () => {
  const folder = sample('three-changes', { openspec: '' });
  installScript(folder, '2.4.2', '');
  rmSync(join(folder, 'node_modules/@fission-ai/openspec/start.js'));
  expect(await used(folder, [openspecFolder(), gitFolder()])).toMatchObject({
    error: { message: expect.stringContaining('is not complete') as string },
  });
});
