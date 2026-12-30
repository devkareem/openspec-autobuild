import { readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, put } from '../../test/helpers.js';
import { commit, project, push, script, stopped, withSearch } from './testing/project.js';

const NAMES = 'Blue Heron\n';
const together = (folder: string, message = 'What you changed') =>
  script(folder, 'one-commit.ts', [message]);

describe('one new commit instead of those with a private thing', () => {
  it('has all files as they are now, also renamed and new ones, and nothing of others', async () => {
    const { folder, remote } = await withSearch(NAMES);
    commit(folder, 'Add', {
      'plan.md': 'for Blue Heron',
      'docs/BlueHeron.md': 'a',
      'mine.txt': 'one',
    });
    // Somebody else changes the main branch in the meantime, and this copy knows it.
    const other = `${folder} of somebody else`;
    git(folder, 'clone', '--quiet', remote, other);
    commit(other, 'Theirs', { 'theirs.txt': 'theirs' });
    git(other, 'push', '--quiet', 'origin', 'HEAD:main');
    git(folder, 'fetch', '--quiet');
    const old = commit(folder, 'More', { 'mine.txt': 'two' });
    const err = await stopped(folder, remote);
    expect(err).toMatch(/Next: .+pnpm one-commit "What you changed"/);

    rmSync(join(folder, 'plan.md'));
    renameSync(join(folder, 'docs/BlueHeron.md'), join(folder, 'docs/client.md'));
    put(join(folder, 'new.txt'), 'new');
    const { code, out } = await together(folder);
    expect(code).toBe(0);
    expect(out).toContain('  A docs/client.md\n  A mine.txt\n  A new.txt\n');
    expect(out).toContain(`git branch before ${old.slice(0, 10)}`);
    expect(git(folder, 'status', '--short')).toBe('');
    const { code: pushed, err: why } = await push(folder, 'origin', 'work');
    expect(pushed, why).toBe(0);
    expect(git(remote, 'log', '--format=%s', 'work')).toBe('What you changed\nStart\n');
    expect(git(remote, 'diff', '--name-status', 'main...work')).toBe(
      'A\tdocs/client.md\nA\tmine.txt\nA\tnew.txt\n',
    );
    // The way back that it names works.
    git(folder, 'branch', 'before', old.slice(0, 10));
    expect(git(folder, 'rev-parse', 'before').trim()).toBe(old);
  });

  it('works again and again, also when nothing was pushed yet', async () => {
    const folder = project({ names: NAMES });
    for (const round of [1, 2, 3]) {
      commit(folder, 'x', { 'x.txt': `Blue Heron ${round}` });
      expect((await script(folder, 'search.ts')).code).toBe(1);
      put(join(folder, 'x.txt'), `fine ${round}`);
      expect((await together(folder, 'Start')).code).toBe(0);
      expect((await script(folder, 'search.ts')).code).toBe(0);
      expect(git(folder, 'log', '--format=%s')).toBe('Start\n');
      expect(git(folder, 'show', 'HEAD:x.txt')).toBe(`fine ${round}`);
    }
  });

  it('shows the name that is set now, and says how to push a branch that was pushed before', async () => {
    const { folder } = await withSearch('');
    commit(folder, 'One', { 'a.txt': 'a' });
    expect((await push(folder, 'origin', 'work')).code).toBe(0);
    git(folder, 'config', 'user.name', 'Red Kite');
    const { out } = await together(folder);
    expect(git(folder, 'log', '--format=%an', '-1')).toBe('Red Kite\n');
    expect(out).toContain('git push --force-with-lease');
    expect((await push(folder, '--force-with-lease', 'origin', 'work')).code).toBe(0);
  });

  it('does not say to push the main branch with force', async () => {
    const { folder } = await withSearch('');
    git(folder, 'switch', '--quiet', 'main');
    commit(folder, 'One', { 'a.txt': 'a' });
    const { code, out } = await together(folder);
    expect(code).toBe(0);
    expect(out).not.toContain('--force');
  });

  // Every way in which Git waits for somebody. It is Git that knows, and not one file that we look for.
  const both = (folder: string) => {
    commit(folder, 'Mine', { 'a.txt': 'mine\n' });
    git(folder, 'switch', '--quiet', '-c', 'side', 'main');
    const theirs = commit(folder, 'Theirs', { 'a.txt': 'theirs\n' });
    git(folder, 'switch', '--quiet', 'work');
    return theirs;
  };
  const tried = (folder: string, ...args: string[]) => {
    try {
      git(folder, ...args);
    } catch {
      // Git ends with an error when it finds a conflict.
    }
  };
  it.each<[string, (folder: string) => void]>([
    [
      'a merge with a conflict',
      (folder) => {
        both(folder);
        tried(folder, 'merge', 'side');
      },
    ],
    [
      'a merge that waits for its commit',
      (folder) => {
        commit(folder, 'Mine', { 'b.txt': 'b' });
        git(folder, 'switch', '--quiet', '-c', 'side', 'main');
        commit(folder, 'Theirs', { 'c.txt': 'c' });
        git(folder, 'switch', '--quiet', 'work');
        tried(folder, 'merge', '--no-commit', '--no-ff', 'side');
      },
    ],
    [
      'a squash with a conflict',
      (folder) => {
        both(folder);
        tried(folder, 'merge', '--squash', 'side');
      },
    ],
    [
      'a cherry-pick with a conflict',
      (folder) => {
        tried(folder, 'cherry-pick', both(folder));
      },
    ],
    [
      'a revert with a conflict',
      (folder) => {
        const old = commit(folder, 'One', { 'a.txt': 'one\n' });
        commit(folder, 'Two', { 'a.txt': 'two\n' });
        tried(folder, 'revert', '--no-edit', old);
      },
    ],
    [
      'a rebase with a conflict',
      (folder) => {
        both(folder);
        tried(folder, 'rebase', 'side');
      },
    ],
    [
      'a stash with a conflict',
      (folder) => {
        commit(folder, 'One', { 'a.txt': 'one\n' });
        put(join(folder, 'a.txt'), 'two\n');
        git(folder, 'stash', '--quiet');
        commit(folder, 'Three', { 'a.txt': 'three\n' });
        tried(folder, 'stash', 'pop');
      },
    ],
    [
      'a conflict without marks, because one side deleted the file',
      (folder) => {
        git(folder, 'switch', '--quiet', '-c', 'side', 'main');
        git(folder, 'rm', '--quiet', 'package.json');
        commit(folder, 'Without it');
        git(folder, 'switch', '--quiet', 'work');
        commit(folder, 'Mine', { 'package.json': '{ "type": "module" }\n' });
        tried(folder, 'merge', '--squash', 'side');
      },
    ],
    [
      'a conflict that somebody forgot in a file',
      (folder) => {
        both(folder);
        tried(folder, 'merge', '--squash', 'side');
        git(folder, 'add', 'a.txt');
      },
    ],
  ])('waits as well for %s', async (_, begin) => {
    const { folder } = await withSearch('');
    begin(folder);
    // A new file shows if anything was touched before the refusal.
    put(join(folder, 'new.txt'), 'new');
    const state = () =>
      ['rev-parse HEAD', 'status --porcelain=v2', 'ls-files --stage']
        .map((one) => git(folder, ...one.split(' ')))
        .join('\n');
    const before = state();
    const { code, out, err } = await together(folder);
    expect({ code, out }).toEqual({ code: 1, out: '' });
    expect(err).toMatch(/\nNext: /);
    expect(state()).toBe(before);
  });

  it('takes in what somebody solved, and nothing waits then', async () => {
    const { folder } = await withSearch('');
    tried(folder, 'cherry-pick', both(folder));
    put(join(folder, 'a.txt'), 'both\n');
    git(folder, 'add', 'a.txt');
    const { code, out } = await together(folder);
    expect(code).toBe(0);
    // It was never pushed, so nobody has to push with force.
    expect(out).not.toContain('--force-with-lease');
    expect(git(folder, 'show', 'HEAD:a.txt')).toBe('both\n');
    expect(git(folder, 'status')).not.toContain('cherry-pick');
  });

  it('leaves the list of private names out, and on this computer', async () => {
    const { folder, remote } = await withSearch(NAMES);
    git(folder, 'add', '--force', '.autobuild/private-names.txt');
    commit(folder, 'x', { 'a.txt': 'a' });
    const err = await stopped(folder, remote);
    expect(err).toContain(
      '1 private thing was found:\n  .autobuild/private-names.txt: the list of private names itself',
    );
    expect(err).toContain('git rm --cached .autobuild/private-names.txt');
    expect(err).not.toContain('Remove it from your files');
    // With the first half of the advice or without it.
    expect((await together(folder)).code).toBe(0);
    expect(git(folder, 'ls-files', '.autobuild')).toBe('');
    expect(readFileSync(join(folder, '.autobuild/private-names.txt'), 'utf8')).toBe(NAMES);
    const { code, err: why } = await push(folder, 'origin', 'work');
    expect(code, why).toBe(0);
  });

  it('shows the words of Git when it does not know who somebody is', async () => {
    const { folder } = await withSearch('');
    commit(folder, 'One', { 'a.txt': 'a' });
    for (const name of ['user.name', 'user.email']) git(folder, 'config', '--unset', name);
    git(folder, 'config', 'user.useConfigOnly', 'true');
    const { code, err } = await together(folder);
    expect(code).toBe(1);
    expect(err).toMatch(/^Git could not do "git commit-tree" in .+ It says:\n/);
    expect(err).toContain('git config --global user.email');
    expect(err).toMatch(/\nNext: Repair what Git says there/);
  });

  it('changes nothing when it cannot be right', async () => {
    const { folder } = await withSearch('');
    commit(folder, 'One', { 'a.txt': 'a' });
    const state = () => git(folder, 'rev-parse', 'HEAD') + git(folder, 'status', '--short');
    const refused = async (args: string[], message: RegExp) => {
      const before = state();
      const { code, out, err } = await script(folder, 'one-commit.ts', args);
      expect({ code, out }).toEqual({ code: 1, out: '' });
      expect(err).toMatch(message);
      expect(err).toMatch(/\nNext: /);
      expect(state()).toBe(before);
    };
    await refused([], /^The new commit needs a text\./);
    await refused(['one', 'two'], /^The new commit needs a text\./);
    git(folder, 'switch', '--quiet', '--detach');
    await refused(['x'], /^You are not on a branch/);
    // The main branch got a new history, and this branch comes from the old one.
    git(folder, 'switch', '--quiet', '--orphan', 'new');
    git(folder, 'update-ref', 'refs/remotes/origin/main', commit(folder, 'New history'));
    git(folder, 'switch', '--quiet', 'work');
    await refused(['x'], /^This branch has nothing in common with the main branch/);
  });
});
