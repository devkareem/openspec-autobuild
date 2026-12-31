import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { limits } from './config.mjs';
import {
  FIRST,
  newLane,
  oneReport,
  read,
  verdict,
  problem,
  setup,
  normal,
} from './testing.mjs';

beforeEach(newLane);

test('after too many serious reviews the owner decides, and a second try goes on with the saved work', async () => {
  let again = false;
  const it = setup((c) => {
    if (c.title === 'go-on') {
      again = true;
      assert.equal(read('src/a.txt'), 'built\n', 'the work of the first try is back');
    }
    if (c.title.startsWith('review') && !again)
      return verdict(
        c.call,
        c.name,
        c.title === 'review-1-use' ? [problem('must'), problem('could', 'Ugly')] : [],
        ['P1', 'P2'],
      );
    return normal(c);
  });
  const first = await it.go();
  assert.equal(first.changes.a.status, 'stuck');
  assert.match(first.changes.a.why, /After 4 reviews[\s\S]*P1 must: Wrong total/);
  assert.match(oneReport(first), /--retry" lets a new session go on with it/);
  assert.deepEqual(
    it.titles().filter((t) => t.startsWith('review')),
    [...FIRST, 'review-2', 'review-3', 'review-4'],
  );
  const before = it.calls.length;
  await it.go();
  assert.equal(it.calls.length, before, 'without the owner, nothing starts again');

  assert.equal((await it.go({ retry: true })).changes.a.status, 'done');
  const at = it.calls.findIndex((c) => c.title === 'go-on');
  assert.equal(at, before);
  assert.equal(it.calls[at].resume, undefined, 'a new session goes on');
  assert.match(it.calls[at].prompt, /P1 must: Wrong total[\s\S]*P2 could: Ugly/);
  assert.match(it.calls[at + 1].prompt, /P1 must: Wrong total/);
  assert.equal(
    new Set(it.calls.map((c) => c.log)).size,
    it.calls.length,
    'every session has its own log',
  );
});

test('no repair starts when the time for one change is over', async () => {
  const { hours } = limits;
  limits.hours = 0;
  try {
    const it = setup((c) =>
      c.title === 'review-1-harm' ? verdict(c.call, c.name, [problem('must')]) : normal(c),
    );
    const { a } = (await it.go()).changes;
    assert.equal(a.status, 'stuck');
    assert.match(a.why, /After 1 reviews and 0 min of work/);
    assert.deepEqual(it.titles(), ['build', ...FIRST]);
  } finally {
    limits.hours = hours;
  }
});

test('the time limit does not matter when no serious problem is left', async () => {
  const { hours } = limits;
  limits.hours = 0;
  try {
    assert.equal((await setup(normal).go()).changes.a.status, 'done');
  } finally {
    limits.hours = hours;
  }
});
