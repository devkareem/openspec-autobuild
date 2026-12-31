import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { FIRST, git, newLane, normal, oneReport, put, read, setup } from './testing.mjs';

beforeEach(newLane);

test('builds, reviews, archives and commits a change', async () => {
  const it = setup(normal);
  const state = await it.go();
  assert.equal(state.changes.a.status, 'done');
  assert.deepEqual(it.titles(), ['build', ...FIRST]);
  assert.equal(git('rev-parse', '--abbrev-ref', 'HEAD'), 'build/a');
  assert.equal(git('status', '--porcelain'), '');
  assert.ok(existsSync('openspec/changes/archive/2030-01-01-a/tasks.md'));
  const report = oneReport(state);
  assert.match(report, /1 of 1 changes are finished/);
  assert.match(report, /The owner looks at it\./);
  assert.match(
    report,
    /Different from the plan[\s\S]*no grid[\s\S]*Decisions made without you[\s\S]*Blue/,
  );
  assert.doesNotMatch(report, /- None/);
  assert.match(git('log', '-1', '--format=%B'), /Co-Authored-By: Claude/);
});

test('the reviewer starts fresh, cannot edit, and leaves nothing behind', async () => {
  const it = setup((c) => {
    if (c.title.startsWith('review')) {
      put('src/left-by-reviewer.txt', 'x');
      put('src/a.txt', 'changed');
    }
    return normal(c);
  });
  await it.go();
  for (const review of it.calls.slice(1)) {
    assert.equal(review.resume, undefined);
    assert.equal(review.readOnly, true);
  }
  assert.equal(existsSync('src/left-by-reviewer.txt'), false);
  assert.equal(read('src/a.txt'), 'built\n');
  assert.match(read('.autobuild/left-by-review-a-1.patch'), /left-by-reviewer/);
  assert.equal(git('stash', 'list'), '', 'the stash is shared with the owner and stays empty');
});

test('sends failed checks back until they pass', async () => {
  const it = setup((c) => (c.title === 'build' ? put('src/half.txt', 'half') : normal(c)));
  assert.equal((await it.go()).changes.a.status, 'done');
  const fix = it.calls.find((c) => c.title === 'fix-checks-1');
  assert.match(fix.prompt, /1 tasks are not ticked/);
  assert.equal(fix.resume, 's');
});
