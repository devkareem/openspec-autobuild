import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { newRepository, oneReport, states } from './testing.mjs';
import { behave, build, events, one } from './testing-coordinate.mjs';

beforeEach(newRepository);

test('a change that has to be alone is built alone', async () => {
  behave(`export const answer = () => sleep(100);`);
  await build([one('a', [], { alone: 'stops Docker' }), one('b'), one('c')]);
  const seen = events();
  assert.deepEqual(
    seen.slice(0, 4).map((e) => e.split(' ')[1]),
    ['a', 'a', 'a', 'a'],
  );
});

test('what needs an answer or a stuck change waits, and the rest is finished', async () => {
  behave(`export const answer = (c) => (c.name === 'a' ? t.good() : undefined);`);
  const questions = [{ question: 'Which color?', recommended: 'Blue', answer: '' }];
  const state = await build([one('a'), one('b', ['a']), one('c', [], { questions })]);
  assert.deepEqual(states(state), { a: 'stuck', b: 'waiting', c: 'asks' });
  assert.equal(state.changes.a.tries, 2);
  assert.match(state.end, /Not finished: a, b, c/);
  assert.equal(existsSync('src/a.txt'), false);
  assert.match(oneReport(state), /waits for your answer[\s\S]*## Stuck/);

  // With an answer it goes on. The session is told the answer, and --retry tries the stuck one again.
  questions[0].answer = 'Green';
  behave(`
    export const answer = (c) => {
      if (c.name === 'c' && !c.prompt.includes('The owner says: Green')) throw new Error('no answer');
      if (c.name === 'c' && !c.prompt.includes('it fits the specs: Use a copy.')) throw new Error('no advice');
    };`);
  const c = one('c', [], { questions, simpler: 'Use a copy.' });
  const later = await build([one('a'), one('b', ['a']), c], {
    retry: true,
  });
  assert.deepEqual(states(later), { a: 'done', b: 'done', c: 'done' });
});
