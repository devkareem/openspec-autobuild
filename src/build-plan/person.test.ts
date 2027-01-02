// The file of the plan, as a person edits it between two starts of the program.
import { chmodSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  answer,
  codeIn,
  computer,
  editPlan,
  planFile,
  planIn,
  planned,
  putChange,
  scripted,
} from '../../test/planned.js';
import { give, waitFor } from '../../test/scripted-agent/play.js';
import { approve, approvedPlan, makePlan } from './index.js';

/** The lines of the order in the file, without what is below each change. */
const orderIn = (folder: string) =>
  [...planIn(folder).matchAll(/^ {2}- change: (.+)$/gm)].map(([, name]) => name);

describe('The plan belongs to the person', () => {
  it('Own order', async () => {
    const folder = planned({ 'add-a': {}, 'add-b': {}, 'add-c': {} });
    const nothing = { 'add-a': {}, 'add-b': {}, 'add-c': {} };
    const { run } = computer(
      answer(nothing),
      answer({ ...nothing, 'add-c': { 'add-a': 'Said too late.' }, 'add-new': {} }),
    );
    await run(folder, 'plan');
    // The last one becomes the first one, with a note.
    editPlan(folder, '  - change: add-c\n', '');
    editPlan(
      folder,
      '  - change: add-a\n',
      '  # I want to see this first.\n  - change: add-c\n  - change: add-a\n',
    );
    putChange(folder, 'add-new');
    const { code, out } = await run(folder, 'plan');
    expect(code).toBe(0);
    expect(out).toContain('New in the plan: "add-new".');
    expect(orderIn(folder)).toEqual(['add-c', 'add-a', 'add-b', 'add-new']);
    expect(planIn(folder)).toContain('  # I want to see this first.\n  - change: add-c\n');
    // What the session says about changes that were there is not taken in.
    expect(planIn(folder)).not.toContain('Said too late');
  });

  it('A mistake in the file', async () => {
    const folder = planned({ 'add-weekly-plan': {}, 'add-grocery-list': {} });
    const text =
      'version: 1\nbuilder: Codex\norder:\n  - change: add-weekly-plan\n  - change: add-grocery-lst\n';
    writeFileSync(planFile(folder), text);
    const { run, received } = computer();
    expect(await run(folder, 'plan')).toEqual({
      code: 1,
      out: '',
      err: 'Line 5 of openspec/autobuild.yaml: There is no change "add-grocery-lst".\nNext: Did you mean "add-grocery-list"? Correct it. If this change is gone, take its lines out. Then start "openspec-autobuild plan" again.\n',
    });
    expect(planIn(folder)).toBe(text);
    expect(received()).toEqual([]);
  });
});

/** Lets the person do something while the session is still reading, which can take minutes. */
async function whileReading(folder: string, needs: Parameters<typeof answer>[0], act: () => void) {
  const { agent, script, received } = scripted([
    { waitFor: 'the person is done' },
    { end: { data: answer(needs) } },
  ]);
  const settings = { folder, agents: [agent], dollars: 5 };
  const first = makePlan(settings);
  await waitFor(script, 'agent 1 runs');
  act();
  give(script, 'the person is done');
  return { first, again: () => makePlan(settings), received };
}

describe('while the session is still reading', () => {
  it('keeps what a person writes into the file', async () => {
    const folder = planned({ 'add-a': {}, 'add-b': {} });
    const text = 'version: 1\nbuilder: Scripted agent\nchecks: []\norder:\n  - change: add-a\n';
    writeFileSync(planFile(folder), text);
    const needs = { 'add-a': {}, 'add-b': { 'add-a': 'It uses a.' } };
    const { first } = await whileReading(folder, needs, () => {
      editPlan(folder, 'add-a\n', 'add-a # Look at the colors\nlimits:\n  hours: 10\n');
    });
    expect(await first).toMatchObject({ limits: { hours: 10 }, builder: 'Scripted agent' });
    expect(planIn(folder)).toBe(
      'version: 1\nbuilder: Scripted agent\nchecks: []\norder:\n  - change: add-a # Look at the colors\n  - change: add-b\n    needs:\n      add-a: It uses a.\nlimits:\n  hours: 10\n',
    );
  });

  it('notices what a person does with the changes', async () => {
    const folder = planned({ 'add-a': {}, 'add-b': {}, 'add-c': {}, 'add-d': {} });
    const needs = { 'add-a': {}, 'add-b': { 'add-a': 'x' }, 'add-c': {}, 'add-d': {} };
    const { first } = await whileReading(folder, needs, () => {
      putChange(folder, 'add-a', { modifies: ['add-b: Do add-b'] });
      rmSync(join(folder, 'openspec/changes/add-c/tasks.md'));
      rmSync(join(folder, 'openspec/changes/add-d'), { recursive: true });
      putChange(folder, 'add-late');
    });
    const plan = await first;
    expect(plan?.order.map(({ change }) => change)).toEqual(['add-b', 'add-a']);
    expect(plan?.apart.map(({ change }) => change)).toEqual(['add-c']);
    expect(plan?.news).toEqual([
      expect.stringMatching(/^Scripted agent reads 4 changes now/),
      expect.stringMatching(/^What the session cost is not known/),
      'Not in the plan yet, because it came in the meantime: add-late. Look at the plan once more to add it.',
      'Not taken in: "add-b" was said to need "add-a", but the specs say that it is the other way around.',
      expect.stringMatching(/^Scripted agent looks now for the commands that check this project\./),
      expect.stringMatching(/^What the session cost is not known/),
    ]);
    // Nobody approves a plan in which something is missing.
    await expect(approve(folder, plan?.approval.code ?? '')).rejects.toThrow(
      'The plan does not fit the changes of this project any more.',
    );
  });

  it('pays no second session when something goes wrong after it', async () => {
    const folder = planned({ 'add-a': {}, 'add-b': {} });
    const text = 'version: 1\nbuilder: Scripted agent\nchecks: []\n';
    writeFileSync(planFile(folder), text);
    const needs = { 'add-a': { 'add-b': 'It uses b.' }, 'add-b': {} };
    const { first, again, received } = await whileReading(folder, needs, () => {
      writeFileSync(planFile(folder), `${text}limits:\n  hour: 10\n`);
    });
    await expect(first).rejects.toThrow(
      'Line 5 of openspec/autobuild.yaml: There is no field "hour"',
    );
    writeFileSync(planFile(folder), `${text}limits:\n  hours: 10\n`);
    const plan = await again();
    expect(plan?.order.map(({ change }) => change)).toEqual(['add-b', 'add-a']);
    expect(plan?.news).toEqual([
      'No session is asked, because the answer of the last one is still there and fits.',
      'New in the plan: "add-b", "add-a".',
    ]);
    expect(received()).toHaveLength(1);
  });
});

it('asks no session when its answer could not be saved', async () => {
  const folder = planned({ 'add-a': {}, 'add-b': {} });
  writeFileSync(planFile(folder), 'version: 1\nbuilder: Scripted agent\n');
  chmodSync(planFile(folder), 0o444);
  const { agent, received } = scripted();
  await expect(makePlan({ folder, agents: [agent], dollars: 5 })).rejects.toThrow(
    /autobuild\.yaml cannot be written: /,
  );
  expect(received()).toEqual([]);
  chmodSync(planFile(folder), 0o644);
});

it('asks and changes nothing when a person moves a change before one that it needs', async () => {
  const folder = planned({ 'add-a': {}, 'add-b': {} });
  const text =
    'version: 1\nbuilder: Codex\norder:\n  - change: add-b\n    needs:\n      add-a: It uses a.\n  - change: add-a\n';
  writeFileSync(planFile(folder), text);
  const { run } = computer();
  expect(await run(folder, 'plan')).toEqual({
    code: 1,
    out: '',
    err: 'Line 4 of openspec/autobuild.yaml: "add-b" stands before "add-a", and needs it: It uses a.\nNext: Move "add-b" behind "add-a", or take the need in line 6 out. Then start "openspec-autobuild plan" again.\n',
  });
  expect(planIn(folder)).toBe(text);
});

it('leaves what is finished in the file, and builds it no more', async () => {
  const folder = planned({ 'add-a': {}, 'add-b': {} });
  const { run, received } = computer(answer({ 'add-a': {}, 'add-b': { 'add-a': 'It uses a.' } }));
  await run(folder, 'plan');
  const text = planIn(folder);
  putChange(folder, 'archive/2026-01-07-add-a');
  rmSync(join(folder, 'openspec/changes/add-a'), { recursive: true });
  const { code, out } = await run(folder, 'plan');
  expect(code).toBe(0);
  expect(out).toContain('1 change, built in this order:\n  1. add-b\n');
  expect(out).toContain('Finished already: add-a\n');
  expect(planIn(folder)).toBe(text);
  expect((await run(folder, 'approve', codeIn(out))).code).toBe(0);
  expect((await approvedPlan(folder)).order.map(({ name }) => name)).toEqual(['add-b']);
  rmSync(join(folder, 'openspec/changes/add-b'), { recursive: true });
  const nothing = await run(folder, 'plan');
  expect(nothing).toMatchObject({ code: 0, err: '' });
  expect(nothing.out).toMatch(/^Nothing is left to build/);
  expect(received()).toHaveLength(1);
});
