import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { inTurn } from './queue.mjs';

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const newFile = () => join(mkdtempSync(join(tmpdir(), 'autobuild-turn-')), 'tests.turn');

test('one test run at a time, and each gets its turn', async () => {
  const file = newFile();
  let running = 0;
  let most = 0;
  const said = [];
  const work = (n) => async () => {
    most = Math.max(most, ++running);
    await pause(40);
    running--;
    return n;
  };
  const all = [1, 2, 3, 4].map((n) => inTurn(file, work(n), { look: 5, say: (t) => said.push(t) }));
  assert.deepEqual(await Promise.all(all), [1, 2, 3, 4]);
  assert.equal(most, 1);
  assert.equal(said.length, 3, 'each one that waits says so once');
  assert.equal(existsSync(file), false);
});

test('a failure gives the turn back', async () => {
  const file = newFile();
  await assert.rejects(
    inTurn(file, () => Promise.reject(new Error('broken'))),
    /broken/,
  );
  assert.equal(await inTurn(file, () => 'next', { look: 5 }), 'next');
});

test('a turn whose program has ended is taken over, and one that lives is not', async () => {
  const file = newFile();
  writeFileSync(file, 'somebody');
  const stop = () => {
    if (++asked > 5) throw new Error('Stopped, as asked.');
  };
  let asked = 0;
  await assert.rejects(
    inTurn(file, () => 'x', { look: 5, stopIfAsked: stop }),
    /as asked/,
  );
  assert.ok(existsSync(file), 'somebody else still has it');

  const long = new Date(Date.now() - 10_000);
  utimesSync(file, long, long);
  assert.equal(await inTurn(file, () => 'mine', { look: 5, old: 5000 }), 'mine');
});

test('a long work keeps its turn, and only the wait is counted as waiting', async () => {
  const file = newFile();
  const order = [];
  let waited = 0;
  const first = inTurn(
    file,
    async () => {
      await pause(400);
      order.push('first');
    },
    { look: 5, old: 120 },
  );
  await pause(120);
  const second = inTurn(file, () => order.push('second'), {
    ...{ look: 5, old: 120, waited: (ms) => (waited = ms) },
  });
  await Promise.all([first, second]);
  assert.deepEqual(order, ['first', 'second']);
  assert.ok(waited > 150, `${waited} ms`);
});
