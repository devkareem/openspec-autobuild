import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { waitFor } from './autobuild.mjs';
import { kindOf, session } from './claude.mjs';
import {
  newRepository,
  read,
  A,
  MINUTE,
  finish,
  good,
  bad,
  verdict,
  problem,
  setup,
  normal,
} from './testing.mjs';

beforeEach(newRepository);

test('from the third serious review on, looks for the shared cause, and after the fifth a new session takes over', async () => {
  const it = setup((c) => {
    const at = Number(/^review-(\d)$/.exec(c.title)?.[1] ?? 9);
    if (at < 7) return verdict(c.call, c.name, [problem('must', `Bug ${at}`)]);
    return { ...(normal(c) ?? good()), sessionId: c.resume ?? `from-${c.title}` };
  });
  const { a } = (await it.go({ changes: [A] })).changes;
  assert.equal(a.status, 'done');
  const fixes = it.calls.filter((c) => c.title.startsWith('fix-review'));
  assert.deepEqual(
    fixes.map((c) => /have in common/.test(c.prompt)),
    [false, false, true, true, true, true],
  );
  assert.deepEqual(
    fixes.map((c) => c.resume),
    ['from-build', 'from-build', 'from-build', 'from-build', undefined, 'from-fix-review-5'],
  );
  assert.match(fixes[4].prompt, /You take over[\s\S]*Bug 5[\s\S]*worked on:[\s\S]*Bug 1/);
  assert.equal(a.tries, undefined, 'it does not count as a second try');
  assert.match(read('.autobuild/REPORT.md'), /A new session took over after review 5/);
});

test('counts only the last cost of each session', async () => {
  let builder = 0;
  const it = setup((c) => {
    if (c.title === 'review-1')
      return { ...verdict(c.call, c.name, [problem('must')]), sessionId: 'r1', cost: 5 };
    if (c.title === 'review-2') return { ...verdict(c.call, c.name), sessionId: 'r2', cost: 7 };
    finish(c.name);
    if (c.title === 'build' && c.count === 1) return good(null, { sessionId: 'b', cost: 10 });
    if (c.count === 1 && !builder++) return bad('exit code 1', { sessionId: 'b' });
    return good(null, { sessionId: 'b', cost: 30 });
  });
  const { a } = (await it.go({ changes: [A] })).changes;
  assert.deepEqual(a.costs, { b: 30, r1: 5, r2: 7 });
  assert.match(read('.autobuild/REPORT.md'), /\$42/);
});

test('waits for the usage window without counting it, and goes on with the same session', async () => {
  const resetsAt = Math.round(Date.now() / 1000) + 2 * 3600;
  const it = setup((c) => {
    if (c.title === 'build' && c.count <= 6)
      return bad('You have hit your session limit · resets 3pm', {
        window: { status: 'rejected', resetsAt },
      });
    if (c.title === 'build' && c.count === 7) return bad('exit code 1');
    return normal(c);
  });
  assert.equal((await it.go({ changes: [A] })).changes.a.status, 'done');
  assert.equal(it.waits.filter((w) => w > 119 * MINUTE && w <= 121 * MINUTE).length, 6);
  assert.equal(it.calls[1].resume, 's');
});

test('knows how long to wait', () => {
  const now = Date.UTC(2030, 0, 1);
  const window = (hours, status = 'rejected') => ({ status, resetsAt: now / 1000 + hours * 3600 });
  assert.equal(waitFor('limit', window(5), now), 301 * MINUTE);
  assert.equal(waitFor('limit', window(70), now), 60 * MINUTE);
  assert.equal(waitFor('limit', window(-1), now), 20 * MINUTE);
  assert.equal(waitFor('limit', window(3, 'allowed'), now), 20 * MINUTE);
  assert.equal(waitFor('limit', null, now), 20 * MINUTE);
  assert.equal(waitFor('busy', window(3), now), 20 * MINUTE);
});

test('knows why a session ended', () => {
  assert.equal(kindOf('Claude usage limit reached'), 'limit');
  assert.equal(kindOf("You've hit your weekly limit · resets Jan 3"), 'limit');
  assert.equal(kindOf('Not logged in · Please run /login'), 'owner');
  assert.equal(kindOf('Credit balance is too low'), 'owner');
  assert.equal(kindOf('API Error: 529 Overloaded'), 'busy');
  assert.equal(kindOf('getaddrinfo ENOTFOUND'), 'busy');
  assert.equal(kindOf('No conversation found with session ID: x'), 'lost');
  assert.equal(kindOf('exit code 1'), 'broken');
  assert.equal(kindOf('no sign of life for 50 minutes'), 'broken');
});

test('a missing sign-in waits for the owner and says so', async () => {
  let seen = '';
  const it = setup(
    (c) =>
      c.title === 'build' && c.count <= 5 ? bad('Not logged in · Please run /login') : normal(c),
    { wait: async () => void (seen = JSON.parse(read('.autobuild/state.json')).needs) },
  );
  const state = await it.go({ changes: [A] });
  assert.equal(state.changes.a.status, 'done');
  assert.match(seen, /Sign in again/);
  assert.equal(state.needs, '');
});

test('a session that breaks again and again is replaced, and then given up', async () => {
  const it = setup((c) => (c.title === 'build' ? bad('exit code 1') : normal(c)));
  const { a } = (await it.go({ changes: [A] })).changes;
  assert.deepEqual(
    it.calls.slice(0, 4).map((c) => c.resume),
    [undefined, 's', 's', undefined],
  );
  assert.deepEqual(it.waits.slice(0, 3), [MINUTE, 5 * MINUTE, 20 * MINUTE]);
  assert.equal(a.tries, 1);
  assert.equal(it.calls[4].title, 'go-on');
  assert.equal(a.status, 'done', 'the second try finished it');
});
