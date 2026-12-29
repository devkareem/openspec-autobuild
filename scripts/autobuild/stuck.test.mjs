import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { nextChange } from './autobuild.mjs';
import { changes as realChanges } from './config.mjs';
import { newRepository, git, put, read, A, B, C, good, setup, normal, states } from './testing.mjs';

beforeEach(newRepository);

test('a stuck change that others wait for gets its second try first', () => {
  const D = { name: 'd', needs: ['b'] };
  const state = { changes: { a: { status: 'stuck', tries: 1 } } };
  assert.equal(nextChange([A, B, D, C], state), A);
  assert.equal(nextChange([A, C, { name: 'e', needs: [] }, B], state), C);
  state.changes.a.tries = 2;
  assert.equal(nextChange([A, B, D], state), undefined);
  assert.equal(
    nextChange(realChanges, { changes: { 'add-project-scan': { status: 'stuck', tries: 1 } } })
      .name,
    'add-project-scan',
  );
  assert.equal(
    nextChange(realChanges, {
      changes: {
        'add-project-scan': { status: 'done' },
        'set-up-github': { status: 'stuck', tries: 1 },
      },
    }).name,
    'add-agent-sessions',
  );
});

test('puts a stuck change aside, builds the rest, and says who waits', async () => {
  const it = setup((c) => (c.name === 'a' ? put('src/a.txt', 'never good') : normal(c)));
  const state = await it.go({ changes: [A, B, C, { name: 'c', needs: [] }] });
  assert.deepEqual(states(state), { a: 'stuck', c: 'done', b: 'waiting' });
  assert.equal(state.changes.a.tries, 2);
  assert.equal(existsSync('src/a.txt'), false, 'unfinished work is not on the build branch');
  assert.ok(existsSync('src/c.txt'), 'finished work stays');
  assert.match(git('show', `${state.changes.a.kept}:src/a.txt`), /never good/);
  assert.match(read('.autobuild/REPORT.md'), /waits for another change[\s\S]*## Stuck/);
});
