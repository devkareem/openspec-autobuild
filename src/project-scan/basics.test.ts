import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  git,
  gitFolder,
  newFolder,
  openspecFolder,
  programFolder,
  put,
  sample,
  start,
  installScript,
} from '../../test/helpers.js';
import { OLDEST } from '../openspec/index.js';

/** A failed scan says one sentence and the next step, and nothing on the standard output. */
async function refusal(folder: string, path?: string[]) {
  const { code, out, err } = await start(folder, ['scan'], path);
  expect({ code, out }).toEqual({ code: 1, out: '' });
  const [message = '', next = '', ...rest] = err.trimEnd().split('\n');
  expect(next).toMatch(/^Next: \S/);
  expect(rest).toEqual([]);
  return { message, next };
}

describe('Missing basics are named', () => {
  it('No OpenSpec in the project', async () => {
    const folder = join(newFolder('no project'), 'below');
    mkdirSync(folder);
    const { message, next } = await refusal(folder, [openspecFolder(), gitFolder()]);
    expect(message).toBe(`There is no OpenSpec project in ${folder} or in a folder above it.`);
    expect(next).toMatch(/ openspec init$/);
  });

  describe('OpenSpec is not installed or too old', () => {
    it('is not installed', async () => {
      const { message, next } = await refusal(sample('three-changes', { openspec: '' }));
      expect(message).toContain('OpenSpec was not found in this project or on this computer');
      expect(message).toContain(`version ${OLDEST} or newer is needed`);
      expect(next).toContain('npm install --global @fission-ai/openspec@latest');
    });

    it('is too old on the computer', async () => {
      const folder = sample('three-changes', { openspec: '' });
      const old = programFolder('openspec', "console.log('1.17.0');\n");
      const { message, next } = await refusal(folder, [old, gitFolder()]);
      expect(message).toContain('OpenSpec of this computer');
      expect(message).toContain(`is version 1.17.0, and version ${OLDEST} or newer is needed`);
      expect(next).toContain('npm install --global @fission-ai/openspec@latest');
    });

    it('is too old in the project, also when the computer has a newer one', async () => {
      const folder = sample('three-changes', { openspec: '' });
      installScript(folder, '1.17.0', "console.log('1.17.0');\n");
      const { message, next } = await refusal(folder, [openspecFolder(), gitFolder()]);
      expect(message).toContain('OpenSpec of this project');
      expect(message).toContain(`is version 1.17.0, and version ${OLDEST} or newer is needed`);
      expect(next).toContain('npm install --save-dev @fission-ai/openspec@latest');
    });
  });

  describe('Not a Git repository', () => {
    it('has no repository', async () => {
      const folder = sample('three-changes', { commit: false });
      const { message, next } = await refusal(folder);
      expect(message).toContain(`${folder} is not in a Git repository`);
      expect(message).toContain('needed because a build works on a copy made with Git');
      expect(next).toContain('git init');
    });

    it('has no commit yet', async () => {
      const folder = sample('three-changes', { commit: false });
      git(folder, 'init', '--quiet');
      const { message, next } = await refusal(folder);
      expect(message).toContain('has no commit yet');
      expect(message).toContain('needed because a build works on a copy made with Git');
      expect(next).toContain('Make the first commit');
    });

    it('has a repository that Git cannot read', async () => {
      const folder = sample('three-changes');
      put(join(folder, '.git/config'), '[broken\n');
      const { message, next } = await refusal(folder);
      expect(message).toMatch(/Git cannot read the repository of .+: bad config line 1/);
      expect(next).toContain('git status');
    });

    it('has no Git at all', async () => {
      const { message, next } = await refusal(sample('three-changes'), [newFolder('no programs')]);
      expect(message).toContain('Git was not found on this computer');
      expect(next).toContain('https://git-scm.com');
    });
  });

  it('passes on what OpenSpec says about a broken configuration', async () => {
    const folder = sample('three-changes');
    put(join(folder, 'openspec/config.yaml'), 'schema: [\n');
    const { message, next } = await refusal(folder);
    expect(message).toContain('OpenSpec cannot read this project: Could not parse');
    expect(next).toContain('Fix the YAML syntax');
  });
});
