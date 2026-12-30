import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { newRepository, git, read, states } from './testing.mjs';
import { behave, build, events, one } from './testing-coordinate.mjs';

beforeEach(newRepository);

test('two changes in the same place are brought together by a session, checked and reviewed again', async () => {
  behave(`
    export const answer = async (c) => {
      if (c.title === 'build') t.put('src/shared.txt', 'from ' + c.name);
      if (c.title !== 'bring-together') return;
      if (!t.read('src/shared.txt').includes('<<<<<<<')) throw new Error('nothing to bring together');
      if (!c.prompt.includes('- src/shared.txt')) throw new Error('the file is not named');
      t.put('src/shared.txt', 'from both');
      return t.good();
    };`);
  const state = await build([one('a'), one('c')]);
  assert.deepEqual(states(state), { a: 'done', c: 'done' });
  assert.equal(read('src/shared.txt'), 'from both');
  const later = events()
    .find((e) => e.includes('bring-together'))
    .split(' ')[1];
  assert.equal(state.changes[later].reviews, 2, 'what the session put together was reviewed');
  assert.equal(git('status', '--porcelain'), '');
  assert.equal(state.changes[later].join, undefined);
});

test('two changes that Git can join but that do not work together are noticed by the checks', async () => {
  behave(`
    const both = () => existsSync('src/a.txt') && existsSync('src/c.txt');
    export const check = () => (both() && !existsSync('src/repaired.txt') ? 'a and c do not fit' : '');
    export const answer = (c) => {
      if (!c.title.startsWith('fix-checks')) return;
      if (!c.prompt.includes('a and c do not fit')) throw new Error('the reason is missing');
      t.put('src/repaired.txt', 'yes');
      return t.good();
    };`);
  const state = await build([one('a'), one('c')]);
  assert.deepEqual(states(state), { a: 'done', c: 'done' });
  assert.equal(events().filter((e) => e.startsWith('begin') && e.includes('fix-checks')).length, 1);
  assert.equal(read('src/repaired.txt'), 'yes');
});
