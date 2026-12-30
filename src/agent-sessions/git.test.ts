// These change the variables of the whole test program, so they have a file of their own.
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { commitAll, git as testGit, newFolder, put } from '../../test/helpers.js';
import { git, ignoredIn, projectOf } from './git.js';

it('Git is asked about the project, also when this program was started from a hook of another one', async () => {
  const [folder, other] = [newFolder(), newFolder('other')];
  for (const place of [folder, other]) {
    put(join(place, '.gitignore'), 'ignored/\n');
    commitAll(place);
  }
  put(join(folder, 'ignored/x'), 'x');
  const top = testGit(folder, 'rev-parse', '--show-toplevel').trim();
  Object.assign(process.env, {
    ...{ GIT_DIR: join(other, '.git'), GIT_WORK_TREE: other },
    GIT_INDEX_FILE: join(other, '.git/index'),
  });
  expect((await git(folder, ['rev-parse', '--show-toplevel'])).toString().trim()).toBe(top);
  expect((await projectOf(folder)).endsWith('project')).toBe(true);
  expect(await ignoredIn(folder)).toEqual(['ignored']);
});
