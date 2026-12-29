import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { session } from './claude.mjs';
import {
  newRepository,
  git,
  put,
  read,
  A,
  C,
  verdict,
  problem,
  setup,
  normal,
  states,
} from './testing.mjs';

beforeEach(newRepository);

test('a second try goes on with the saved work and every known problem', async () => {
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
        c.title === 'review-1' ? [problem('must'), problem('could', 'Ugly')] : [],
        ['P1', 'P2'],
      );
    return normal(c);
  });
  assert.equal((await it.go({ changes: [A] })).changes.a.status, 'done');
  const at = it.calls.findIndex((c) => c.title === 'go-on');
  assert.equal(it.calls.slice(0, at).filter((c) => c.title.startsWith('review')).length, 8);
  assert.equal(it.calls[at].resume, undefined, 'a new session goes on');
  assert.match(it.calls[at].prompt, /P1 must: Wrong total[\s\S]*P2 could: Ugly/);
  assert.match(it.calls[at + 1].prompt, /P1 must: Wrong total/);
  assert.equal(
    new Set(it.calls.map((c) => c.log)).size,
    it.calls.length,
    'every session has its own log',
  );
});

test('brings saved work and newer work together when both changed the same file', async () => {
  let again = false;
  const it = setup((c) => {
    if (c.title === 'go-on') {
      again = true;
      assert.match(c.prompt, /could not bring both together[\s\S]*- src\/shared\.txt/);
      assert.match(read('src/shared.txt'), /<<<<<<</);
      put('src/shared.txt', 'from both');
    }
    if (c.name === 'a' && !again) return put('src/shared.txt', 'from a');
    if (c.name === 'c' && c.title === 'build') put('src/shared.txt', 'from c');
    return normal(c);
  });
  assert.deepEqual(states(await it.go({ changes: [A, C] })), { a: 'done', c: 'done' });
  assert.equal(read('src/shared.txt'), 'from both');
  assert.equal(git('status', '--porcelain'), '');
  assert.match(git('log', '--merges', '--format=%s'), /a: build/);
});
