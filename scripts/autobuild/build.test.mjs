import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { newLane, git, put, read, verdict, problem, setup, normal, oneReport } from './testing.mjs';

beforeEach(newLane);

test('builds, reviews, archives and commits a change', async () => {
  const it = setup(normal);
  const state = await it.go();
  assert.equal(state.changes.a.status, 'done');
  assert.deepEqual(it.titles(), ['build', 'review-1']);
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
  assert.equal((await it.go()).changes.a.status, 'done');
  const fix = it.calls.find((c) => c.title === 'fix-checks-1');
  assert.match(fix.prompt, /1 tasks are not ticked/);
  assert.equal(fix.resume, 's');
});

test('serious problems are fixed and reviewed again, together with the small ones of that review', async () => {
  const it = setup((c) => {
    if (c.title === 'review-1')
      return verdict(c.call, c.name, [problem('must'), problem('could', 'Ugly')]);
    return normal(c);
  });
  const state = await it.go();
  assert.deepEqual(it.titles(), ['build', 'review-1', 'fix-review-1', 'review-2']);
  assert.match(it.calls[2].prompt, /P1 must: Wrong total[\s\S]*P2 could: Ugly/);
  assert.match(it.calls[3].prompt, /P1 must: Wrong total[\s\S]*P2 could: Ugly/);
  assert.match(it.calls[3].prompt, new RegExp(`"git diff ${state.changes.a.base}" shows`));
  assert.deepEqual(
    state.changes.a.problems.map((p) => `${p.id} ${p.state}`),
    ['P1 fixed', 'P2 fixed'],
  );
});

test('small problems of a review without a serious one stay on the list, without another round', async () => {
  const it = setup((c) => {
    if (c.title === 'review-1') return verdict(c.call, c.name, [problem('must')]);
    if (c.title === 'review-2')
      return verdict(c.call, c.name, [problem('should', 'Slow'), problem('could', 'Ugly')]);
    return normal(c);
  });
  const state = await it.go();
  assert.equal(state.changes.a.status, 'done');
  assert.deepEqual(it.titles(), ['build', 'review-1', 'fix-review-1', 'review-2']);
  assert.match(
    oneReport(state),
    /left on the list[\s\S]*should: Slow[\s\S]*could: Ugly[\s\S]*1 problems of earlier reviews were fixed/,
  );
  assert.match(read('.autobuild/run.log'), /with 2 small problems on the list/);
});

test('a problem that a later review still sees stays open', async () => {
  const it = setup((c) => {
    if (c.title === 'review-1') return verdict(c.call, c.name, [problem('must')]);
    if (c.title === 'review-2') return verdict(c.call, c.name, [], ['P1']);
    return normal(c);
  });
  assert.equal((await it.go()).changes.a.status, 'done');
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
  await it.go();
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
  await it.go();
  assert.deepEqual(it.titles(), ['build', 'review-1']);
});
