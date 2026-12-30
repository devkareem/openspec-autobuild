import { renameSync, rmSync } from 'node:fs';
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
    // In the middle of a merge.
    git(folder, 'switch', '--quiet', '-c', 'side', 'HEAD~1');
    commit(folder, 'Other', { 'a.txt': 'b' });
    git(folder, 'switch', '--quiet', 'work');
    expect(() => git(folder, 'merge', '--quiet', 'side')).toThrow();
    await refused(['x'], /^A merge is not finished here/);
    git(folder, 'merge', '--abort');
    git(folder, 'switch', '--quiet', '--detach');
    await refused(['x'], /^You are not on a branch/);
    // The main branch got a new history, and this branch comes from the old one.
    git(folder, 'switch', '--quiet', '--orphan', 'new');
    git(folder, 'update-ref', 'refs/remotes/origin/main', commit(folder, 'New history'));
    git(folder, 'switch', '--quiet', 'work');
    await refused(['x'], /^This branch has nothing in common with the main branch/);
  });
});
