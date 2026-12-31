import assert from 'node:assert/strict';
import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { FIRST, newLane, git, problem, put, realCopy, setup, normal, verdict } from './testing.mjs';

beforeEach(newLane);

test('stops when asked and goes on later with the same session', async () => {
  const it = setup((c) => {
    if (c.title === 'build') put('.autobuild/STOP', '');
    return normal(c);
  });
  const state = await it.go();
  assert.equal(state.changes.a.status, 'building');
  assert.match(state.end, /Stopped, as asked/);
  const later = setup(normal);
  assert.equal((await later.go()).changes.a.status, 'done');
  assert.deepEqual(later.titles(), FIRST);
});

test('a reviewer that has answered is not asked again after the run ended', async () => {
  let copyOfUse = '';
  const it = setup((c) => {
    if (c.title === 'review-1-promises') return verdict(c.call, c.name, [problem('should', 'Slow')]);
    if (c.title !== 'review-1-use') return normal(c);
    copyOfUse = c.cwd;
    throw new Error('the computer went off');
  });
  await assert.rejects(it.go({ copy: realCopy }), /went off/);
  assert.notEqual(copyOfUse, process.cwd());
  assert.equal(existsSync(copyOfUse), false);
  const later = setup(normal);
  const state = await later.go();
  assert.deepEqual(later.titles(), ['review-1-use']);
  assert.equal(state.changes.a.status, 'done');
  assert.deepEqual(
    state.changes.a.problems.map((p) => p.title),
    ['Slow'],
  );
});

test('after a stop in the middle of a review, nothing of the reviewer gets into the work', async () => {
  const it = setup((c) => {
    if (!c.title.startsWith('review')) return normal(c);
    put('src/left-by-reviewer.txt', 'x');
    throw new Error('the computer went off');
  });
  await assert.rejects(it.go(), /went off/);
  await setup(normal).go();
  assert.equal(existsSync('src/left-by-reviewer.txt'), false);
});

test('goes on after it ended between archiving and the commit', async () => {
  const it = setup(normal);
  await assert.rejects(
    it.go({
      archive: async () => {
        mkdirSync('openspec/changes/archive');
        renameSync('openspec/changes/a', 'openspec/changes/archive/2030-01-01-a');
        throw new Error('the computer went off');
      },
    }),
  );
  const later = setup(normal);
  assert.equal((await later.go()).changes.a.status, 'done');
  assert.deepEqual(later.titles(), []);
  assert.equal(git('status', '--porcelain'), '');
});
