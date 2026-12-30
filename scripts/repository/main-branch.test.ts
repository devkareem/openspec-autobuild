import { describe, expect, it } from 'vitest';
import { git, programFolder } from '../../test/helpers.js';
import {
  branchesOf,
  commit,
  emptyRemote,
  forHooks,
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

  it('A direct push, with another name or address for the same repository', async () => {
    const { folder, remote } = await withSearch('');
    commit(folder, 'Clean', { 'a.txt': 'a' });
    git(folder, 'remote', 'add', 'also', remote);
    git(folder, 'remote', 'add', 'other', emptyRemote());
    git(folder, 'config', 'remote.other.pushurl', `${remote}/`);
    for (const to of [remote, remote.replaceAll('\\', '/'), 'also', 'other']) {
      const err = await stopped(folder, remote, to, 'work:main');
      expect(err).toContain('the branch main changes only through a proposed change');
    }
    // Also the address that origin only pushes to.
    git(folder, 'config', 'remote.origin.url', emptyRemote());
    git(folder, 'config', 'remote.origin.pushurl', remote);
    expect(await stopped(folder, remote, remote, 'work:main')).toContain('changes only through');
    // GitHub under a name from the settings of SSH. This is refused before anybody is asked.
    const ssh = programFolder('ssh', "console.log('hostname github.com');");
    const id = git(folder, 'rev-parse', 'work').trim();
    for (const address of [
      'git@github-work:octocat/x.git',
      'https://www.github.com/octocat/x.git',
    ]) {
      const { code, err } = await script(folder, 'before-push.ts', ['work', address], {
        path: [ssh, ...forHooks()],
        input: `refs/heads/work ${id} refs/heads/main ${'1'.repeat(40)}\n`,
      });
      expect(code).toBe(1);
      expect(err).toContain('the branch main changes only through a proposed change');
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

  it('gets no advice that needs a main branch when it is empty', async () => {
    const { folder } = await withSearch('Blue Heron\n');
    const backup = emptyRemote();
    git(folder, 'remote', 'add', 'backup', backup);
    commit(folder, 'x', { 'x.txt': 'Blue Heron' });
    expect(await stopped(folder, backup, 'backup', 'work')).not.toContain('git fetch');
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
