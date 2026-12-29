import { chmodSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, put, root } from '../../test/helpers.js';
import {
  branchesOf,
  commit,
  emptyRemote,
  forHooks,
  PlayedGitHub,
  project,
  push,
  script,
  stopped,
  withSearch,
} from './testing/project.js';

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
    git(folder, 'config', 'remote.origin.url', remote);
    for (const branch of ['main', 'work'])
      expect(await stopped(folder, remote, 'origin', branch)).toMatch(
        /does not exist at .+ yet[\s\S]+pnpm github/,
      );
  });
});

describe('another remote than the project', () => {
  it('has no rules of its own, and is searched all the same', async () => {
    const { folder } = await withSearch('Blue Heron\n');
    const backup = emptyRemote();
    git(folder, 'remote', 'add', 'backup', backup);
    commit(folder, 'Fine');
    for (const what of ['work', 'work:main', 'main:other']) {
      const { code, err } = await push(folder, 'backup', what);
      expect(code, err).toBe(0);
    }
    expect(branchesOf(backup)).toEqual(['refs/heads/main', 'refs/heads/other', 'refs/heads/work']);
    commit(folder, 'x', { 'x.txt': 'Blue Heron' });
    const err = await stopped(folder, backup, 'backup', 'work');
    expect(err).toContain('x.txt, line 1: the name');
    expect(err).toContain('If only you can see it, you can decide to pass by the search');
    expect(await stopped(folder, git(folder, 'config', 'remote.origin.url').trim())).not.toContain(
      '--no-verify',
    );
  });

  it('is the project when it is on GitHub', async () => {
    const { folder } = await withSearch('');
    const remote = emptyRemote();
    // Git reads the address of GitHub from this folder instead, so nothing leaves the computer.
    const address = 'https://github.com/octocat/openspec-autobuild.git';
    git(folder, 'config', `url.${remote}.insteadOf`, address);
    const id = git(folder, 'rev-parse', 'work').trim();
    const { code, err } = await script(folder, 'before-push.ts', ['public', address], {
      path: forHooks(),
      input: `refs/heads/work ${id} refs/heads/work ${'0'.repeat(40)}\n`,
    });
    expect(code).toBe(1);
    expect(err).toContain(
      'does not exist at https://github.com/octocat/openspec-autobuild.git yet',
    );
    expect(err).toContain(
      'It works with the remote "origin", so this address has to be that remote.',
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
    expect(err).toMatch(
      /^This copy already has hooks in .+\.other\. Git runs the hooks of one folder only/,
    );
    expect(git(folder, 'config', 'core.hooksPath').trim()).toBe('.other');
    expect(existsSync(join(folder, '.other'))).toBe(false);
  });

  it('does not turn off the hooks of the person without a word', async () => {
    const { folder, remote } = await withSearch('Blue Heron\n');
    git(folder, 'config', '--unset', 'core.hooksPath');
    const own = (name: string, text: string) => {
      put(join(folder, '.git/hooks', name), `#!/bin/sh\n${text}\n`);
      chmodSync(join(folder, '.git/hooks', name), 0o755);
    };
    put(join(folder, '.git/hooks/pre-rebase.sample'), 'a sample of Git');
    own('pre-commit', 'echo my own check >> checked.txt');
    const { code, err } = await script(folder, 'hook.ts');
    expect(code).toBe(1);
    expect(err).toMatch(
      /^This copy already has hooks in .+hooks: pre-commit\. .+ so the search was not turned on\.\n/,
    );
    expect(() => git(folder, 'config', 'core.hooksPath')).toThrow();
    commit(folder, 'x', { 'x.txt': 'Blue Heron' });
    expect(existsSync(join(folder, 'checked.txt'))).toBe(true);

    // The script for GitHub says the same, and goes on.
    const { code: ended, out } = await new PlayedGitHub().setUp(folder, 'yes');
    expect(ended).toBe(1);
    expect(out).toContain('hooks: pre-commit. Git runs the hooks of one folder only');

    // The way that keeps both, with the line that the message names.
    own('pre-push', /run this line: (.+?)\. If you/.exec(err)?.[1] ?? '');
    expect(await stopped(folder, remote)).toContain('x.txt, line 1: the name');

    rmSync(join(folder, '.git/hooks/pre-commit'));
    rmSync(join(folder, '.git/hooks/pre-push'));
    expect((await script(folder, 'hook.ts')).code).toBe(0);
  });
});
