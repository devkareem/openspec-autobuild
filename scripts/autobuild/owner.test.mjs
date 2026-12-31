import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { openTasks } from './checks.mjs';
import { laneFolder } from './coordinate.mjs';
import {
  FIRST,
  finish,
  newLane,
  newRepository,
  normal,
  oneReport,
  put,
  read,
  setup,
  states,
  TASKS,
} from './testing.mjs';
import { behave, build, folders, one } from './testing-coordinate.mjs';

const tasks = 'openspec/changes/a/tasks.md';
const evidence = 'openspec/changes/a/evidence.md';
const asks = (words) =>
  put(evidence, `## Checked live\n\n- Used it.\n\n## Needs the owner\n\n- ${words}\n`);

test('a task that only the owner can do does not stop the review, and is not forgotten', async () => {
  newLane();
  const it = setup((c) => {
    if (c.title !== 'build') return normal(c);
    finish('a');
    put(tasks, TASKS);
    asks('**Task 1.1:** try it with your own account.');
  });
  const first = await it.go();
  assert.equal(first.changes.a.status, 'owner');
  assert.deepEqual(it.titles(), ['build', ...FIRST], 'no repair of what no session can do');
  assert.ok(existsSync(tasks), 'it is not archived');
  assert.match(oneReport(first), /0 of 1 changes[\s\S]*## Needs you now[\s\S]*your own account/);
  assert.doesNotMatch(oneReport(first), /## Stuck/);

  const before = it.calls.length;
  assert.equal((await it.go()).changes.a.status, 'owner');
  assert.equal(it.calls.length, before, 'nothing starts before the owner has done it');

  put(tasks, TASKS.replace('[ ]', '[x]'));
  assert.equal((await it.go()).changes.a.status, 'done');
  assert.deepEqual(it.titles().slice(before), ['review-2'], 'what the owner added is reviewed too');
});

test('knows a task of the owner by its number, and nothing else', () => {
  newLane();
  const owners = (words) => {
    asks(words);
    return openTasks('a').owners.length;
  };
  assert.equal(owners('Task 1.1: sign in.'), 1);
  assert.equal(owners('For tasks 1.0 and 1.1, sign in.'), 1);
  for (const words of ['Task 1.10: sign in.', 'Task 1.1.2: sign in.', 'Task 11.1', 'Node 1.1', 'None'])
    assert.equal(owners(words), 0, words);
  assert.equal(openTasks('a').left.length, 1);
});

test('stops when a session changes nothing and the same checks fail again', async () => {
  newLane();
  const it = setup((c) => (c.title === 'build' ? finish('a') : undefined), {
    runChecks: async () => ({ report: 'A test fails.', notChecked: [] }),
  });
  const { a } = (await it.go()).changes;
  assert.equal(a.status, 'stuck');
  assert.match(a.why, /the last session changed nothing:\s+A test fails/);
  assert.deepEqual(it.titles(), ['build', 'fix-checks-1', 'go-on', 'fix-checks-1']);
});

test('others go on while a change waits for the owner, and it goes on when the task is ticked', async () => {
  newRepository();
  behave(`
    export const answer = ({ name, title }) => {
      if (name !== 'a' || title !== 'build') return;
      t.finish('a');
      t.put('${tasks}', t.TASKS);
      t.put('${evidence}', '## Checked live\\n\\n- Used it.\\n\\n## Needs the owner\\n\\n- Task 1.1: sign in.\\n');
      return t.good();
    };`);
  const plan = [one('a'), one('b', ['a']), one('c')];
  assert.deepEqual(states(await build(plan)), { a: 'owner', b: 'waiting', c: 'done' });
  assert.deepEqual(states(await build(plan)), { a: 'owner', b: 'waiting', c: 'done' });
  const own = join(laneFolder('a'), tasks);
  put(own, read(own).replace('[ ]', '[x]'));
  assert.deepEqual(states(await build(plan)), { a: 'done', b: 'done', c: 'done' });
});

test('a running build goes on by itself when the owner has ticked the task', async () => {
  newRepository();
  behave(`
    export const answer = async ({ name, title }) => {
      if (title !== 'build') return;
      if (name === 'a') {
        t.finish('a');
        t.put('${tasks}', t.TASKS);
        t.put('${evidence}', '## Checked live\\n\\n- Used it.\\n\\n## Needs the owner\\n\\n- Task 1.1: sign in.\\n');
        return t.good();
      }
      if (name === 'b') return;
      // The owner does it while the other change is still being built.
      const state = () => JSON.parse(t.read('../a/.autobuild/state.json')).changes.a.status;
      while (state() !== 'owner') await sleep(20);
      t.put('../a/${tasks}', t.TASKS.replace('[ ]', '[x]'));
      while (existsSync('../a')) await sleep(20);
      return t.finish('c');
    };`);
  const result = await build([one('a'), one('b', ['a']), one('c')]);
  assert.deepEqual(states(result), { a: 'done', b: 'done', c: 'done' });
});

test('removes the folder of a finished change, also with very long paths in it', async () => {
  newRepository();
  const long = `.autobuild/${'x'.repeat(120)}/${'y'.repeat(120)}/file.txt`;
  behave(`
    export const answer = ({ title }) => {
      if (title === 'build') t.put(${JSON.stringify(long)}, 'x');
    };`);
  assert.deepEqual(states(await build([one('a')])), { a: 'done' });
  assert.equal(existsSync(laneFolder('a')), false);
  assert.equal(folders(), 1);
});
