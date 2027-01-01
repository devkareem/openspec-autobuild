import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { branches, copyOf, finish, follow, newProject } from '../../test/copies.js';
import { git, photograph, put } from '../../test/helpers.js';
import { bringBack, removeCopy } from './index.js';

describe('Results come back as a branch', () => {
  it('Looking at a result early', async () => {
    const project = newProject();
    git(project, 'branch', 'idea');
    git(project, 'tag', 'v1');
    const before = branches(project);
    const copy = await copyOf(project);
    expect(branches(project)).toBe(before);
    // The person has files that are not committed, and is on another branch.
    put(join(project, 'a.txt'), 'edited\n');
    put(join(project, 'new.txt'), 'new\n');
    git(project, 'add', 'new.txt');
    const files = () =>
      Object.entries(photograph(project)).filter(
        ([path]) => !path.startsWith(join(project, '.git')),
      );
    const mine = [files(), readFileSync(join(project, '.git/index')), git(project, 'status')];

    const first = finish(copy, 'add-login');
    git(copy.folder, 'tag', 'of-the-run');
    expect(await bringBack(copy)).toEqual({ isUpToDate: true });
    // The second of five is being built, and not finished.
    put(join(copy.workIn, 'half.txt'), 'half\n');
    expect(branches(project)).toBe(`${copy.branch} ${first}${before}`);
    expect(git(project, 'show', `${copy.branch}:add-login.txt`)).toBe('add-login\n');
    const second = finish(copy, 'add-maps');
    expect(branches(project)).toBe(`${copy.branch} ${first}${before}`);
    expect(await bringBack(copy)).toEqual({ isUpToDate: true });
    expect(await bringBack(copy)).toEqual({ isUpToDate: true });
    expect(branches(project)).toBe(`${copy.branch} ${second}${before}`);
    expect(git(project, 'tag')).toBe('v1\n');
    expect(existsSync(join(project, '.git/FETCH_HEAD'))).toBe(false);
    expect([files(), readFileSync(join(project, '.git/index')), git(project, 'status')]).toEqual(
      mine,
    );
  });

  it('The person is on that branch', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    finish(copy, 'add-login');
    await bringBack(copy);
    git(project, 'checkout', '--quiet', copy.branch);
    put(join(project, 'a.txt'), 'edited\n');
    const before = photograph(project);
    const commit = finish(copy, 'add-maps');
    const brought = await bringBack(copy);
    if (brought.isUpToDate) throw new Error('The branch of the person was moved.');
    expect(brought.message).toContain(`You are on the branch ${copy.branch} now`);
    expect(photograph(project)).toEqual(before);
    // The person does what it says, and keeps the file that is not committed.
    git(copy.folder, 'tag', 'also-of-the-run');
    follow(brought.next, project);
    expect(git(project, 'tag')).toBe('');
    expect(git(project, 'rev-parse', 'HEAD')).toBe(commit);
    expect(readFileSync(join(project, 'a.txt'), 'utf8')).toBe('edited\n');
    expect(await bringBack(copy)).toEqual({ isUpToDate: true });
  });

  it('and commits of the person on that branch are never lost', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    finish(copy, 'add-login');
    await bringBack(copy);
    git(project, 'checkout', '--quiet', copy.branch);
    git(project, 'commit', '--quiet', '--allow-empty', '-m', 'mine');
    git(project, 'checkout', '--quiet', 'main');
    const before = branches(project);
    const commit = finish(copy, 'add-maps');
    const brought = await bringBack(copy);
    expect(brought).toMatchObject({ isUpToDate: false });
    expect(JSON.stringify(brought)).toContain(
      'has commits that the newest state of the run does not',
    );
    expect(branches(project)).toBe(before);
    git(copy.folder, 'tag', 'of-the-run');
    follow(brought.isUpToDate ? '' : brought.next, project);
    expect(git(project, 'tag')).toBe('');
    expect(git(project, 'rev-parse', `${copy.branch}-${commit.slice(0, 8)}`)).toBe(commit);
  });

  it('and nothing that is on it goes away again, also when a session throws it away', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    const first = finish(copy, 'add-login');
    await bringBack(copy);
    const before = branches(project);
    git(copy.folder, 'reset', '--quiet', '--hard', 'HEAD~1');
    // With and without something new after that.
    for (const more of [[], ['add-maps']]) {
      for (const name of more) finish(copy, name);
      const brought = await bringBack(copy);
      if (brought.isUpToDate) throw new Error('The person was not told.');
      expect(brought.message).toBe(
        `The branch ${copy.branch} has commits that the newest state of the run does not build on, so it was left alone.`,
      );
      expect(branches(project)).toBe(before);
    }
    await expect(removeCopy(project)).rejects.toThrow(/of yours has: "add-maps: done"\.$/);
    const brought = await bringBack(copy);
    follow(brought.isUpToDate ? '' : brought.next, project);
    expect(await removeCopy(project)).toMatchObject({ folder: copy.folder });
    expect(git(project, 'rev-parse', copy.branch)).toBe(first);
    expect(git(project, 'show', `${copy.branch}:add-login.txt`)).toBe('add-login\n');
  });

  it('and each state that a session has written anew can be had, wherever the person is', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    const first = finish(copy, 'add-login');
    await bringBack(copy);
    for (const words of ['better words', 'best words']) {
      git(copy.folder, 'commit', '--quiet', '--amend', '-m', words);
      const brought = await bringBack(copy);
      follow(brought.isUpToDate ? '' : brought.next, project);
      const now = git(copy.folder, 'rev-parse', 'HEAD');
      expect(git(project, 'rev-parse', `${copy.branch}-${now.slice(0, 8)}`)).toBe(now);
      expect(git(project, 'rev-parse', copy.branch)).toBe(first);
      git(project, 'checkout', '--quiet', copy.branch);
    }
  });

  it('on a branch of its own for each run', async () => {
    const project = newProject();
    const first = await copyOf(project);
    finish(first, 'add-login');
    await bringBack(first);
    await removeCopy(project);
    const second = await copyOf(project);
    expect(first.branch).toMatch(/^autobuild-\d{4}-\d\d-\d\d$/);
    expect(second.branch).not.toBe(first.branch);
    expect(second.branch).toMatch(/^autobuild-/);
  });

  it('with the contents that Git LFS keeps beside the commits', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    const name = 'ab'.repeat(32);
    // What Git LFS itself does for a large file. It is not on every computer.
    put(join(copy.folder, '.git/lfs/objects/ab/ab', name), 'a picture\n');
    finish(copy, 'add-picture');
    const store = join(project, '.git/lfs');
    put(join(store, 'objects/cd/cd', 'cd'.repeat(32)), 'of the person\n');
    expect(await bringBack(copy)).toEqual({ isUpToDate: true });
    expect(readFileSync(join(store, 'objects/ab/ab', name), 'utf8')).toBe('a picture\n');
    expect(readdirSync(join(store, 'tmp'))).toEqual([]);
    // One that comes after that does not get lost with the copy either.
    const later = 'ef'.repeat(32);
    put(join(copy.folder, '.git/lfs/objects/ef/ef', later), 'another one\n');
    await removeCopy(project);
    expect(readFileSync(join(store, 'objects/ef/ef', later), 'utf8')).toBe('another one\n');
    expect(readdirSync(join(store, 'objects')).sort()).toEqual(['ab', 'cd', 'ef']);
  });

  it('and another mistake of Git is said and not passed over', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    finish(copy, 'add-login');
    // Git keeps a branch as a file, so this name is taken by a folder.
    git(project, 'branch', `${copy.branch}/mine`);
    await expect(bringBack(copy)).rejects.toThrow(/could not be brought into/);
  });
});
