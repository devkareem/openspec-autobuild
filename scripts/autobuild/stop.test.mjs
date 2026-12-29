import assert from 'node:assert/strict';
import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { newRepository, git, put, A, setup, normal } from './testing.mjs';

beforeEach(newRepository);

test('stops when asked and goes on later with the same session', async () => {
  const it = setup((c) => {
    if (c.title === 'build') put('.autobuild/STOP', '');
    return normal(c);
  });
  const state = await it.go({ changes: [A] });
  assert.equal(state.changes.a.status, 'building');
  assert.match(state.end, /Stopped, as asked/);
  const later = setup(normal);
  assert.equal((await later.go({ changes: [A] })).changes.a.status, 'done');
  assert.deepEqual(later.titles(), ['review-1']);
});

test('after a stop in the middle of a review, nothing of the reviewer gets into the work', async () => {
  const it = setup((c) => {
    if (!c.title.startsWith('review')) return normal(c);
    put('src/left-by-reviewer.txt', 'x');
    throw new Error('the computer went off');
  });
  await assert.rejects(it.go({ changes: [A] }), /went off/);
  await setup(normal).go({ changes: [A] });
  assert.equal(existsSync('src/left-by-reviewer.txt'), false);
});

test('goes on after it ended between archiving and the commit', async () => {
  const it = setup(normal);
  await assert.rejects(
    it.go({
      changes: [A],
      archive: async () => {
        mkdirSync('openspec/changes/archive');
        renameSync('openspec/changes/a', 'openspec/changes/archive/a');
        throw new Error('the computer went off');
      },
    }),
  );
  const later = setup(normal);
  assert.equal((await later.go({ changes: [A] })).changes.a.status, 'done');
  assert.deepEqual(later.titles(), []);
  assert.equal(git('status', '--porcelain'), '');
});

test('stops the run when Docker went down', async () => {
  let alarm;
  const it = setup(
    (c) => {
      if (c.title === 'build') alarm();
      return normal(c);
    },
    { watch: async (f) => ((alarm = f), () => {}) },
  );
  const state = await it.go({ changes: [A] });
  assert.equal(state.changes.a.status, 'building');
  assert.match(state.end, /Docker went down/);
});
