import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, root } from '../../test/helpers.js';
import { commit, emptyRemote, project, script, stopped, withSearch } from './testing/project.js';

describe('The main branch stays whole', () => {
  it('A direct push', async () => {
    const { folder, remote } = await withSearch('');
    commit(folder, 'Clean', { 'a.txt': 'a' });
    for (const what of ['work:main', '+work:main', ':main']) {
      const err = await stopped(folder, remote, 'origin', what);
      expect(err).toContain('the branch main changes only through a proposed change');
      expect(err).toMatch(
        /Next: Push your work as a branch .+ git push origin HEAD:refs\/heads\/.+ pull request/,
      );
    }
  });

  it('leaves the first push of all to the script that asks', async () => {
    const { folder } = await withSearch('');
    const remote = emptyRemote();
    git(folder, 'remote', 'add', 'new', remote);
    for (const branch of ['main', 'work'])
      expect(await stopped(folder, remote, 'new', branch)).toMatch(
        /does not exist at .+ yet[\s\S]+pnpm github/,
      );
  });
});

describe('turning the search on', () => {
  it('is never done by installing the packages', () => {
    const { scripts } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(
      Object.keys(scripts).filter((name) => /^(?:pre|post)?(?:install|prepare)/.test(name)),
    ).toEqual([]);
  });

  it('leaves the hooks of somebody else alone', async () => {
    const folder = project();
    git(folder, 'config', 'core.hooksPath', '.other');
    const { code, err } = await script(folder, 'hook.ts');
    expect(code).toBe(1);
    expect(err).toContain('already takes its hooks from .other');
    expect(git(folder, 'config', 'core.hooksPath').trim()).toBe('.other');
    expect(existsSync(join(folder, '.other'))).toBe(false);
  });
});
