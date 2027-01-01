import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { runChecks } from './checks.mjs';
import * as ask from './prompts.mjs';
import { newLane, git, put, finish, setup, normal } from './testing.mjs';

beforeEach(newLane);

test('does not start without the list of private names', async () => {
  rmSync('.autobuild/private-names.txt');
  await assert.rejects(setup(normal).go(), /private-names\.txt is missing/);
});

test('runs the fast checks first, and then both systems at the same time', async () => {
  const base = git('rev-parse', 'HEAD');
  finish('a');
  put('src/a.test.ts', "describe('It works', () => it('Good a', () => {}));\n");
  const check = async (answer, linux = { checked: true, ok: true, out: '' }) => {
    const lines = [];
    const said = [];
    const result = await runChecks('a', base, {
      say: (t) => said.push(t),
      run: async (line) => (lines.push(line), answer(line, lines.filter((l) => l === line).length)),
      linux: async () => (lines.push('linux'), linux),
    });
    return { ...result, lines, said: said.join('\n') };
  };
  const all = ['pnpm install --frozen-lockfile', 'pnpm format:check', 'pnpm specs', 'pnpm check'];
  const ok = { ok: true, out: '' };

  const fine = await check(() => ok);
  assert.equal(fine.report, '');
  assert.deepEqual(fine.lines, [...all, 'linux']);

  const failed = await check((line) => (line === 'pnpm check' ? { ok: false, out: 'red' } : ok));
  assert.match(failed.report, /pnpm check[\s\S]*red/);
  assert.deepEqual(failed.lines, [...all, 'linux', 'pnpm check']);
  assert.doesNotMatch(failed.report, /by chance/);

  const both = await check((line) => (line === 'pnpm check' ? { ok: false, out: 'red' } : ok), {
    checked: true,
    ok: false,
    out: 'red on Linux',
  });
  assert.match(both.report, /red[\s\S]*red on Linux/, 'one round of repair gets both');

  const ugly = await check((line) => ({ ok: line !== 'pnpm format:check', out: 'ugly' }));
  assert.deepEqual(ugly.lines, all, 'Linux waits until the fast checks pass');

  const chance = await check((line, n) =>
    line === 'pnpm check' && n === 1 ? { ok: false, out: 'red once' } : ok,
  );
  assert.match(chance.report, /fails by chance[\s\S]*red once/);

  const noDocker = await check(() => ok, {
    checked: false,
    ok: false,
    out: 'Docker is not running',
  });
  assert.equal(noDocker.report, '');
  assert.match(noDocker.notChecked[0], /Linux: Docker is not running/);
  assert.match(noDocker.said, /NOT CHECKED/);

  rmSync('src/a.test.ts');
  assert.match((await check(() => ok)).report, /Scenarios without a test[\s\S]*It works > Good a/);
});

test('every prompt has the boundaries and the notes of its change', () => {
  const name = 'add-project-copy';
  const all = [
    ask.implement(name),
    ask.fixChecks(name, 'x'),
    ask.fixProblems(name, 'x'),
    ask.takeOver(name, 'x', 'y', 'abc123'),
    ask.goOnWithStuck(name, { why: 'x', problems: 'y', conflicts: ['z'], base: 'abc123' }),
    ask.bringTogether(name, ['src/x.ts'], 'abc123'),
    ...Object.keys(ask.looks).map((look) => ask.review(name, look, '', 'abc123')),
    ask.reviewRepairs(name, 'x', 'abc123', 'def456'),
    ask.reviewRepairs(name, '', 'abc123'),
  ];
  for (const text of all) {
    assert.match(text, /Boundaries of this run/);
    assert.match(text, /only by the full id that "docker run" gave back/);
    assert.doesNotMatch(text, /undefined|\[object/);
  }
});
