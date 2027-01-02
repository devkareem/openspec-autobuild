import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { newProject } from '../../test/copies.js';
import { git, newFolder, photograph, put } from '../../test/helpers.js';
import { filesOfCommit, freshCopy, lastCommit, throwAway } from './index.js';

it('makes a copy of the last commit with the named files, and throws all of it away', async () => {
  const project = newProject({ '.gitignore': '.env*\n', 'src/a.txt': 'a\n' });
  put(join(project, 'a.txt'), 'not committed\n');
  put(join(project, '.env'), 'X=1\n');
  put(join(project, '.env.local'), 'Y=1\n');
  const before = photograph(project);
  const folder = join(newFolder('place'), 'not there yet/copy');
  expect(await freshCopy(project, folder, ['.env'])).toBe(folder);
  expect(readFileSync(join(folder, 'a.txt'), 'utf8')).toBe('one\n');
  expect(readFileSync(join(folder, '.env'), 'utf8')).toBe('X=1\n');
  expect(existsSync(join(folder, '.env.local'))).toBe(false);
  // It does not know where it comes from, and what somebody does in it reaches nobody else.
  expect(git(folder, 'remote')).toBe('');
  const elsewhere = newFolder('elsewhere');
  put(join(elsewhere, 'mine.txt'), 'mine');
  symlinkSync(elsewhere, join(folder, 'link'), 'junction');
  expect(await throwAway(folder)).toBe(true);
  expect(existsSync(folder)).toBe(false);
  expect(existsSync(join(elsewhere, 'mine.txt'))).toBe(true);
  expect(photograph(project)).toEqual(before);
  expect(await throwAway(folder)).toBe(true);
});

it('goes on with one that is whole, and makes one anew that was not', async () => {
  const project = newProject();
  const folder = join(newFolder('place'), 'copy');
  mkdirSync(`${folder}-part/.git`, { recursive: true });
  await freshCopy(project, folder);
  put(join(folder, 'new.txt'), 'made by a session');
  await freshCopy(project, folder);
  expect(existsSync(join(folder, 'new.txt'))).toBe(true);
  expect(existsSync(`${folder}-part`)).toBe(false);
});

it('works in the folder of a project that is only a part of its repository', async () => {
  const repository = newProject({ 'shop/a.txt': 'shop\n' });
  const project = join(repository, 'shop');
  const folder = join(newFolder('place'), 'copy');
  expect(await freshCopy(project, folder)).toBe(join(folder, 'shop'));
  put(join(project, 'a.txt'), 'not committed\n');
  expect(await lastCommit(project, 'a.txt')).toBe('shop\n');
  expect(await lastCommit(project, 'b.txt')).toBeUndefined();
  // Also what is beside the project, because a check can start something there.
  expect([...(await filesOfCommit(project)).keys()]).toEqual(['../a.txt', 'a.txt']);
  expect(await filesOfCommit(join(folder, 'shop'))).toEqual(await filesOfCommit(project));
});

it('leaves nothing behind when the copy cannot be finished, and no file of the person', async () => {
  // The person ignores the second one now, and their last commit does not.
  const project = newProject({ '.gitignore': '.env\n!other.local\n' });
  put(join(project, '.gitignore'), '.env\nother.local\n');
  for (const name of ['.env', 'other.local']) put(join(project, name), 'X=1\n');
  const place = newFolder('place');
  // The copy has .env by then.
  await expect(freshCopy(project, join(place, 'copy'), ['.env', 'other.local'])).rejects.toThrow(
    'The file other.local is not ignored in your last commit',
  );
  expect(readdirSync(place)).toEqual([]);
});
