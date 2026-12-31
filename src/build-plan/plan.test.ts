// The whole program, as a person uses it in a terminal, with the real OpenSpec and a stand-in for the agent.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { claude, withoutPath } from '../../test/claude-code.js';
import { root, start, versions } from '../../test/helpers.js';
import {
  answer,
  computer,
  computerWith,
  editPlan,
  planIn,
  planned,
  putChange,
  scripted,
  type SampleChange,
} from '../../test/planned.js';
import { spokeAs, stillRunning } from '../../test/running.js';
import { runFolderOf } from '../run-folder/index.js';
import { makePlan, type ShownPlan } from './index.js';

const MEALS = 'It takes the meals of the week from there.';
const names = ({ order }: ShownPlan) => order.map(({ change }) => change);

describe('Each change has its place and reason', () => {
  it.each(Object.entries(versions))(
    'A change builds on another (%s OpenSpec)',
    async (_, openspec) => {
      const changes = {
        'add-grocery-list': { created: '2026-01-02' },
        'add-weekly-plan': { created: '2026-01-05' },
      };
      const folder = planned(changes, { openspec });
      const needs = { 'add-grocery-list': { 'add-weekly-plan': MEALS }, 'add-weekly-plan': {} };
      const { run, received } = computer(answer(needs));
      const { code, out, err } = await run(folder, 'plan');
      expect({ code, err }).toEqual({ code: 0, err: '' });
      expect(out).toMatch(/^Claude Code reads 2 changes now, .* stops at 5 dollars/);
      expect(out).toContain('The session reported 0.25 dollars.');
      expect(out).toContain(
        `2 changes, built in this order:\n  1. add-weekly-plan\n  2. add-grocery-list\n     needs add-weekly-plan: ${MEALS}\n`,
      );
      expect(planIn(folder)).toContain(
        `order:\n  - change: add-weekly-plan\n  - change: add-grocery-list\n    needs:\n      add-weekly-plan: ${MEALS}\n`,
      );
      expect(received()).toMatchObject([{ readOnly: true, budget: 5 }]);
      // Now everything is known, so nobody has to pay for another look.
      const again = JSON.parse((await run(folder, 'plan', '--json')).out) as ShownPlan;
      expect(again.order).toEqual([
        { change: 'add-weekly-plan', state: 'ready', needs: [] },
        {
          ...{ change: 'add-grocery-list', state: 'ready' },
          needs: [{ change: 'add-weekly-plan', why: MEALS }],
        },
      ]);
      expect(received()).toHaveLength(1);
    },
  );

  it('A change that is not ready', async () => {
    const folder = planned({ 'add-maps': { tasks: null }, 'add-routes': {}, 'add-songs': {} });
    const why = 'It draws the way on the map.';
    const needs = { 'add-maps': {}, 'add-routes': { 'add-maps': why }, 'add-songs': {} };
    const { run, received } = computer(answer(needs));
    const { code, out } = await run(folder, 'plan');
    expect(code).toBe(0);
    expect(out).toContain('1 change, built in this order:\n  1. add-songs\n\nNot built:\n');
    expect(out).toContain('  -  add-maps\n     The file tasks.md is missing.\n     Next: Let your');
    expect(out).toContain(
      `  -  add-routes\n     needs add-maps: ${why}\n     It waits for add-maps.\n`,
    );
    const apart =
      'not_ready:\n  add-maps: The file tasks.md is missing.\n  add-routes: It waits for add-maps.\n';
    expect(planIn(folder)).toContain(apart);

    // As soon as it can be built, everything is in its place, and nobody has to read it all again.
    putChange(folder, 'add-maps');
    const { out: later } = await run(folder, 'plan');
    expect(later).toContain('  1. add-maps\n  2. add-routes\n');
    expect(later).not.toContain('Not built');
    expect(planIn(folder)).not.toContain('not_ready');
    expect(received()).toHaveLength(1);
  });
});

describe('Dependencies in the specs are kept', () => {
  it('The agent misses a dependency', async () => {
    const folder = planned({
      'a-login': { created: '2026-01-09', adds: ['login: Sign in'] },
      'b-codes': { created: '2026-01-01', modifies: ['login: Sign in'] },
    });
    // It even wants the wrong one first.
    const needs = { 'b-codes': {}, 'a-login': { 'b-codes': 'It needs the codes.' } };
    // An agent reads the JSON and has to tell the person everything.
    const { out } = await computer(answer(needs)).run(folder, 'plan', '--json');
    const { order, news } = JSON.parse(out) as ShownPlan;
    const why = 'It modifies the requirement "Sign in" that a-login adds.';
    expect(order).toEqual([
      { change: 'a-login', state: 'ready', needs: [] },
      { change: 'b-codes', state: 'ready', needs: [{ change: 'a-login', why }] },
    ]);
    expect(news).toContain(
      'Not taken in: "a-login" was said to need "b-codes", but the specs say that it is the other way around.',
    );
    expect(planIn(folder)).not.toContain('It needs the codes.');
  });
});

describe('A circle is not guessed away', () => {
  it('Two changes need each other', async () => {
    const folder = planned({ 'add-a': {}, 'add-b': {}, 'add-c': {} });
    const needs = {
      ...{ 'add-a': { 'add-b': 'It uses b.' }, 'add-b': { 'add-a': 'It uses a.' } },
      'add-c': { 'add-a': 'It uses a too.' },
    };
    const { run, received } = computer(answer(needs));
    const lineOf = (text: string) => planIn(folder).split('\n').indexOf(text) + 1;
    const { code, err } = await run(folder, 'plan');
    expect(code).toBe(1);
    expect(err).toContain(
      '"add-b" needs "add-a" (It uses a.), and "add-a" needs "add-b" (It uses b.)',
    );
    const lines = ['      add-a: It uses a.', '      add-b: It uses b.'].map(lineOf);
    expect(err).toContain(
      `Next: Decide which of these needs is wrong, and take line ${lines.join(' or line ')} out of openspec/autobuild.yaml.`,
    );
    editPlan(folder, '    needs:\n      add-a: It uses a.\n', '');
    const { out } = await run(folder, 'plan');
    expect(out).toContain('  1. add-b\n  2. add-a\n');
    expect(received()).toHaveLength(1);
  });
});

/** Puts a change there whose proposal OpenSpec does not like, or without one. */
function putOdd(folder: string, change: string, proposal: string | null, about: SampleChange = {}) {
  putChange(folder, change, about);
  const file = join(folder, 'openspec/changes', change, 'proposal.md');
  if (proposal === null) rmSync(file);
  else writeFileSync(file, proposal);
}

it('reads the specs of every change, whatever its proposal looks like', async () => {
  const folder = planned({ 'c-codes': { modifies: ['login: Sign in'] }, 'd-doors': {} });
  putOdd(folder, 'e-login', '## Motivation\n\nPeople want it.\n', { adds: ['login: Sign in'] });
  putOdd(folder, 'b-extra', null, { modifies: ['login: Sign in'] });
  // This one is not ready, and what it adds counts all the same.
  putOdd(folder, 'f-files', null, { adds: ['files: Keep it'], tasks: null });
  putOdd(folder, 'a-paper', '## Motivation\n', { removes: ['files: Keep it'] });
  const names = ['a-paper', 'b-extra', 'c-codes', 'd-doors', 'e-login', 'f-files'];
  const { agent } = scripted([
    { end: { data: answer(Object.fromEntries(names.map((name) => [name, {}]))) } },
  ]);
  const plan = await makePlan({ folder, agents: [agent], dollars: 5 });
  expect(plan?.order.map(({ change }) => change)).toEqual([
    // The only one that needs nothing is the oldest of those that can come first.
    'd-doors',
    'e-login',
    'b-extra',
    'c-codes',
  ]);
  expect(plan?.apart.map(({ change, reasons }) => [change, reasons.at(-1)?.message])).toEqual([
    ['f-files', expect.any(String) as string],
    ['a-paper', 'It waits for f-files.'],
  ]);
});

it('leaves the repository of the person alone, whatever the terminal says about it', async () => {
  const folder = planned({ 'add-a': {}, 'add-b': {} });
  const { path, received } = computer(answer({ 'add-a': {}, 'add-b': {} }));
  const config = () => readFileSync(join(folder, '.git/config'), 'utf8');
  const before = config();
  // As with an alias that calls "git --git-dir=... --work-tree=.".
  const variables = { GIT_DIR: join(folder, '.git'), GIT_WORK_TREE: '.' };
  const { code } = await start(folder, ['plan'], path, variables);
  expect(code).toBe(0);
  expect(config()).toBe(before);
  // The session does not learn about it either.
  expect(Object.keys(received()[0]?.env ?? {})).not.toContain('GIT_DIR');
});

it('goes on where it was interrupted, and leaves no program and no copy behind', async () => {
  const folder = planned({ 'add-a': {}, 'add-b': {} });
  const { path, script, received, run } = computerWith([
    [...claude.init(), { start: 'helper' }, { waitFor: 'nobody says this' }],
    [
      ...claude.init(),
      ...claude.result({ structured_output: answer({ 'add-a': {}, 'add-b': {} }) }),
    ],
  ]);
  const program = spawn(process.execPath, [join(root, 'dist/cli/index.js'), 'plan'], {
    ...{ cwd: folder, stdio: 'ignore' },
    env: { ...withoutPath(), PATH: path.join(delimiter) },
  });
  // It ends in the first moment in which something can be left behind.
  await spokeAs(script, 'helper');
  const ended = once(program, 'close');
  program.kill('SIGKILL');
  await ended;
  const { code, out } = await run(folder, 'plan');
  expect(code).toBe(0);
  expect(out).toContain('  1. add-a\n  2. add-b\n');
  const [first, second] = received();
  expect(second?.sessionId).toBe(first?.args[first.args.indexOf('--session-id') + 1]);
  expect(await stillRunning(script, 'helper')).toBe(false);
  expect(readdirSync(join(runFolderOf(folder), 'plan'))).toEqual(['record']);
});

it('asks nobody when there is only one change', async () => {
  const folder = planned({ 'add-a': {} });
  const { run, received } = computer();
  const { out } = await run(folder, 'plan', '--json');
  expect(names(JSON.parse(out) as ShownPlan)).toEqual(['add-a']);
  expect(received()).toEqual([]);
});
