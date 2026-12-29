import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import {
  newRepository,
  git,
  put,
  read,
  A,
  verdict,
  problem,
  setup,
  normal,
  states,
} from './testing.mjs';

beforeEach(newRepository);

test('builds, reviews, archives and commits every change in order', async () => {
  const it = setup(normal);
  assert.deepEqual(states(await it.go()), { a: 'done', b: 'done', c: 'done' });
  assert.deepEqual(
    it.calls.map((c) => `${c.name} ${c.title}`),
    ['a build', 'a review-1', 'b build', 'b review-1', 'c build', 'c review-1'],
  );
  assert.equal(git('rev-parse', '--abbrev-ref', 'HEAD'), 'build/first-three');
  assert.equal(git('status', '--porcelain'), '');
  assert.ok(existsSync('openspec/changes/archive/a/tasks.md'));
  const report = read('.autobuild/REPORT.md');
  assert.match(report, /3 of 3 changes are finished/);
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
  await it.go({ changes: [A] });
  const review = it.calls.find((c) => c.title === 'review-1');
  assert.equal(review.resume, undefined);
  assert.equal(review.readOnly, true);
  assert.equal(existsSync('src/left-by-reviewer.txt'), false);
  assert.equal(read('src/a.txt'), 'built\n');
  assert.match(read('.autobuild/left-by-review-a-2.patch'), /left-by-reviewer/);
  assert.equal(git('stash', 'list'), '', 'the stash is shared with the owner and stays empty');
});

test('sends failed checks back until they pass', async () => {
  const it = setup((c) => (c.title === 'build' ? put('src/half.txt', 'half') : normal(c)));
  assert.equal((await it.go({ changes: [A] })).changes.a.status, 'done');
  const fix = it.calls.find((c) => c.title === 'fix-checks-1');
  assert.match(fix.prompt, /1 tasks are not ticked/);
  assert.equal(fix.resume, 's');
});

test('serious problems are fixed and reviewed again, and the report says what happened to each', async () => {
  const it = setup((c) => {
    if (c.title === 'review-1')
      return verdict(c.call, c.name, [problem('must'), problem('could', 'Ugly')]);
    if (c.title === 'review-2') return verdict(c.call, c.name, [problem('should', 'Slow')], ['P2']);
    return normal(c);
  });
  const { a } = (await it.go({ changes: [A] })).changes;
  assert.deepEqual(it.titles(), ['build', 'review-1', 'fix-review-1', 'review-2', 'fix-review-2']);
  assert.match(it.calls[3].prompt, /P1 must: Wrong total[\s\S]*P2 could: Ugly/);
  assert.deepEqual(
    a.problems.map((p) => `${p.id} ${p.state}`),
    ['P1 fixed', 'P2 worked', 'P3 worked'],
  );
  assert.match(
    read('.autobuild/REPORT.md'),
    /not reviewed again[\s\S]*Ugly[\s\S]*Slow[\s\S]*1 problems of earlier reviews were fixed/,
  );
});

test('a problem that a later review still sees stays open', async () => {
  const it = setup((c) => {
    if (c.title === 'review-1') return verdict(c.call, c.name, [problem('must')]);
    if (c.title === 'review-2') return verdict(c.call, c.name, [], ['P1']);
    return normal(c);
  });
  assert.equal((await it.go({ changes: [A] })).changes.a.status, 'done');
  assert.deepEqual(it.titles(), [
    'build',
    'review-1',
    'fix-review-1',
    'review-2',
    'fix-review-2',
    'review-3',
  ]);
});

test('a review that leaves something out is asked once more', async () => {
  const it = setup((c) => {
    if (c.title !== 'review-1') return normal(c);
    const lazy = verdict(c.call, c.name);
    lazy.data.scenarios = [];
    return { ...lazy, sessionId: 'reviewer' };
  });
  await it.go({ changes: [A] });
  assert.deepEqual(it.titles(), ['build', 'review-1', 'review-1-rest']);
  assert.match(it.calls[2].prompt, /It works > Good a/);
  assert.equal(it.calls[2].resume, 'reviewer');
});

test('a problem without steps cannot stop a change', async () => {
  const it = setup((c) =>
    c.title === 'review-1'
      ? verdict(c.call, c.name, [{ ...problem('must'), howToSeeIt: ' ' }])
      : normal(c),
  );
  await it.go({ changes: [A] });
  assert.deepEqual(it.titles(), ['build', 'review-1']);
});
