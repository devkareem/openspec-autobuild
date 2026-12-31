import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { newRepository, git, put, read } from './testing.mjs';
import {
  circle,
  combine,
  documentedNeeds,
  makePlan,
  outOfDate,
  show,
  startable,
  steps,
  wrongWith,
} from './plan.mjs';

beforeEach(newRepository);

const change = (name, needs = [], more = {}) => ({
  ...{ name, alone: '', files: [], questions: [] },
  needs: needs.map((n) => ({ change: n, why: `uses ${n}`, by: 'session' })),
  ...more,
});
const names = (changes) => changes.map((c) => c.name);
const nothing = { done: [], out: [], running: [] };

test('reads the needs of the owner from the table of the document', () => {
  const table = `| # | Change | What it adds | Needs |
|---|---|---|---|
| 1 | \`add-a\` | The program | |
| 2 | \`add-b\` | More, 1 of 2 | 1 |
| | **Stop: look at it** | | |
| 3 | \`add-c\` | The rest | 1, 2 |
| 1 | Which license? | MIT |`;
  assert.deepEqual(
    [...documentedNeeds(table)],
    [
      ['add-a', []],
      ['add-b', ['add-a']],
      ['add-c', ['add-a', 'add-b']],
    ],
  );
});

test('a need counts when the session or the owner names it, and finished ones are left out', () => {
  const answer = { changes: [change('b', ['a', 'x']), change('c', ['x'])] };
  const written = new Map([
    ['b', ['a']],
    ['c', ['b']],
  ]);
  const [b, c] = combine(answer, written, ['x']);
  assert.deepEqual(
    b.needs.map((n) => [n.change, n.by]),
    [['a', 'both']],
  );
  assert.deepEqual(
    c.needs.map((n) => [n.change, n.by]),
    [['b', 'document']],
  );
});

test('starts everything that needs nothing unfinished, up to the limit, the most awaited first', () => {
  const all = [change('a'), change('b'), change('c', ['b']), change('d', ['c']), change('e')];
  assert.deepEqual(names(startable(all, nothing, 2)), ['b', 'a']);
  assert.deepEqual(names(startable(all, nothing, 9)), ['b', 'a', 'e']);
  assert.deepEqual(names(startable(all, { ...nothing, running: ['b'] }, 2)), ['a']);
  assert.deepEqual(names(startable(all, { ...nothing, done: ['b'] }, 9)), ['c', 'a', 'e']);
  // What needs a stuck change waits, and the rest goes on.
  assert.deepEqual(names(startable(all, { ...nothing, out: ['b'] }, 9)), ['a', 'e']);
});

test('one that has to be alone has nothing next to it, and is not put off for good', () => {
  const all = [change('a', [], { alone: 'stops Docker' }), change('b', ['a']), change('c')];
  assert.deepEqual(names(startable(all, nothing, 3)), ['a']);
  assert.deepEqual(startable(all, { ...nothing, running: ['a'] }, 3), []);
  assert.deepEqual(startable(all, { ...nothing, running: ['c'] }, 3), []);
});

test('a change waits until the owner answered its questions', () => {
  const question = { question: 'Which color?', recommended: 'Blue', answer: '' };
  const all = [change('a', [], { questions: [question] }), change('b')];
  assert.deepEqual(names(startable(all, nothing, 3)), ['b']);
  question.answer = 'Green';
  assert.deepEqual(names(startable(all, nothing, 3)), ['a', 'b']);
});

test('shows what runs side by side, with every reason', () => {
  const all = [
    change('a'),
    change('b', ['a'], { files: ['package.json'] }),
    change('c', ['a'], { files: ['package.json'] }),
    change('d', ['z']),
    change('e', ['a', 'c'], { files: ['package.json'] }),
  ];
  assert.deepEqual(steps(all, 3), [['a'], ['c', 'b'], ['e']]);
  const text = show({ changes: all }, 3);
  assert.match(text, /5 changes in 3 steps/);
  assert.match(text, /2\. c \+ b/);
  assert.match(text, /b needs a \(only the session\): uses a/);
  assert.match(text, /c \+ b: package\.json/);
  assert.match(text, /e needs c/);
  assert.doesNotMatch(text, /e needs a/, 'it follows from c');
  assert.match(text, /d waits for z, which is not in this plan/);
});

test('shows what could be simpler or smaller, and an older plan without it still works', () => {
  const answer = {
    changes: [
      change('a', [], { simpler: 'Use a copy.', split: 'First the scan, then the report.' }),
      change('b'),
    ],
  };
  const text = show({ changes: combine(answer, new Map(), []) }, 3);
  assert.match(text, /Could be simpler[^\n]*\n {2}a: Use a copy\./);
  assert.match(text, /cut in two[^\n]*\n {2}a: First the scan, then the report\./);
  assert.doesNotMatch(text, / b: |undefined/);
  assert.doesNotMatch(show({ changes: [change('b')] }, 3), /simpler|cut in two/);
});

test('refuses wrong names, missing changes and circles', () => {
  const answer = { changes: [change('a', ['a']), change('b', ['ghost']), change('x')] };
  const wrong = wrongWith(answer, ['a', 'b', 'c'], []).join(' ');
  for (const part of [
    /c is missing/,
    /x is not a pending/,
    /a cannot need itself/,
    /b needs ghost/,
  ])
    assert.match(wrong, part);
  assert.equal(circle([change('a', ['b']), change('b')]), null);
  assert.deepEqual(circle([change('a', ['b']), change('b', ['c']), change('c', ['b'])]), [
    'b',
    'c',
    'b',
  ]);
});

test('asks again after a wrong answer, keeps the answers of the owner, and notices an edit', async () => {
  const asked = [];
  const questions = [{ question: 'Which color?', recommended: 'Blue' }];
  const ask = async (pending, wrong) => {
    asked.push(wrong);
    if (asked.length === 1) return { changes: [change('a')] };
    return { changes: [change('a', [], { questions }), change('b', ['a']), change('c')] };
  };
  const plan = await makePlan({ ask });
  assert.match(asked[1].join(' '), /b is missing\. c is missing/);
  assert.deepEqual(steps(plan.changes, 3), [['a', 'c'], ['b']]);

  put(
    '.autobuild/plan.json',
    read('.autobuild/plan.json').replace('"answer": ""', '"answer": "Red"'),
  );
  const again = await makePlan({ ask });
  assert.equal(again.changes[0].questions[0].answer, 'Red');

  assert.deepEqual(outOfDate(again), []);
  put('openspec/changes/b/proposal.md', '## What Changes\n\n- Something else.\n');
  git('add', '-A');
  git('commit', '--quiet', '-m', 'edit');
  assert.deepEqual(outOfDate(again), ['b']);

  assert.deepEqual(names((await makePlan({ ask, only: ['a'] })).changes), ['a']);
  await assert.rejects(makePlan({ ask, only: ['ghost'] }), /Not a pending change: ghost/);
  await assert.rejects(makePlan({ ask: async () => ({ changes: [] }) }), /in three tries/);
});
