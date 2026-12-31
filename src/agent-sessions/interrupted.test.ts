import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { soon, TestClock } from '../../test/clock.js';
import { commitAll, git, newFolder, put, root } from '../../test/helpers.js';
import { needsOf } from '../../test/reviewer.js';
import { spokeAs, stillRunning } from '../../test/running.js';
import {
  receivedIn,
  scriptedAdapter,
  writeScript,
  type ScriptedCall,
} from '../../test/scripted-agent/index.js';
import { give } from '../../test/scripted-agent/play.js';
import { createAgent } from './adapter.js';
import { ProgramTree, thisSystem, type Traces } from './programs.js';
import type { RunRecord } from './records.js';
import { Run, type Step } from './run.js';
import { Store } from './store.js';

const done: ScriptedCall = [{ end: { text: 'Done.', cost: 1 } }];

function setUp(calls: ScriptedCall[], more: Partial<Step> = {}) {
  const script = newFolder('script');
  writeScript(script, calls);
  const folder = newFolder('run');
  const project = newFolder();
  put(join(project, 'a.txt'), 'as it was\n');
  commitAll(project);
  const step: Step = { purpose: 'build', prompt: 'Build it.', folder: project, ...more };
  const settings = { agent: createAgent(scriptedAdapter(script)), folder };
  return {
    ...{ script, folder, project, step },
    settings,
    open: () => new Run({ ...settings, clock: new TestClock() }),
    received: () => receivedIn(script),
  };
}

type Setup = ReturnType<typeof setUp>;

/** Lets another program follow the step, and ends that program when `isReady`. */
async function interrupt(
  { script, folder, step }: Setup,
  isReady: () => boolean | Promise<boolean>,
  ...how: 'without a group'[]
) {
  const program = join(root, 'test/follower.ts');
  const args = [program, script, folder, JSON.stringify(step), ...how];
  const child = spawn(process.execPath, args, { stdio: 'inherit', windowsHide: true });
  const ended = once(child, 'exit');
  while (!(await isReady())) await soon();
  give(script, 'the program ends');
  await ended;
}

/**
 * What the program has written down about its session so far. It has the run, so this looks at a copy. Only of
 * the database, because it replaces the files next to it at any time.
 */
async function tracesIn(folder: string): Promise<Traces | undefined> {
  const copy = newFolder('copy');
  const store = new Store(copy);
  try {
    for (const name of ['run.db', 'run.db-journal'])
      if (existsSync(join(folder, name))) copyFileSync(join(folder, name), join(copy, name));
    await store.open();
    return store.read('traces') as Traces | undefined;
  } catch {
    // It was just writing.
    return undefined;
  } finally {
    store.close();
  }
}

/** The program held on to the agent after this one was started, and nobody has looked at all programs yet. */
const isHeldAfter =
  ({ script, folder }: Setup, name: string) =>
  async () => {
    const { at } = await spokeAs(script, name);
    const traces = await tracesIn(folder);
    if (process.platform === 'linux') return traces !== undefined;
    return (traces?.first?.heldUntil ?? 0) > at;
  };

/** The program has written down that this one belongs to the session. */
const isKnown =
  ({ script, folder }: Setup, name: string) =>
  async () => {
    const { pid } = await spokeAs(script, name);
    return (await tracesIn(folder))?.programs.some((program) => program.pid === pid) === true;
  };

describe('A broken session is continued', () => {
  it.each([
    ['', []],
    [', also without a group', ['without a group' as const]],
  ])('Crash of the program itself: only one agent works on the project then%s', async (_, how) => {
    const setup = setUp([
      [
        { say: 'I start a server.' },
        { start: 'server' },
        { waitFor: 'go on' },
        { write: { 'late.txt': 'written by an agent that nobody follows\n' } },
      ],
      done,
    ]);
    const { script, project, step, open, received } = setup;
    await interrupt(setup, isKnown(setup, 'server'), ...how);
    // The server was started so that it goes on by itself. With a group, Windows ends it all the same.
    const isEnded = process.platform === 'win32' && how.length === 0;
    expect(await stillRunning(script, 'server')).toBe(!isEnded);

    const run = open();
    // Only looking at the record says nothing about an end, because somebody could still work on it.
    expect(run.record.sessions[0]?.parts[0]?.outcome).toBeUndefined();
    expect(run.record.worked).toBeGreaterThan(0);
    expect(await run.step(step)).toMatchObject({ outcome: 'done', session: 1 });
    expect(run.record.sessions[0]).toMatchObject({
      costIsIncomplete: true,
      parts: [
        { outcome: 'other', reason: expect.stringContaining('itself ended') as string },
        { outcome: 'done' },
      ],
    });
    expect(received()[1]).toMatchObject({ sessionId: 'session-1' });
    expect(received()[1]?.prompt).toContain('Look at the state of the work first');

    expect(await stillRunning(script, 'server')).toBe(false);
    expect(await stillRunning(script, 'agent 1')).toBe(false);
    give(script, 'go on');
    expect(existsSync(join(project, 'late.txt'))).toBe(false);
  });

  it('also with what the agent has started just before', async () => {
    const setup = setUp([[{ start: 'server' }, { waitFor: 'never' }], done]);
    const { script, folder, step, open } = setup;
    await interrupt(setup, isHeldAfter(setup, 'server'), 'without a group');
    expect(await stillRunning(script, 'server')).toBe(true);
    // As if nobody had looked at all programs in time.
    const store = new Store(folder);
    await store.open();
    store.write('traces', { ...(store.read('traces') as Traces), programs: [] });
    store.close();
    expect(await open().step(step)).toMatchObject({ outcome: 'done', session: 1 });
    expect(await stillRunning(script, 'server')).toBe(false);
  });

  it('also when nobody has looked at its programs even once', async () => {
    const { script, step, settings } = setUp([[{ start: 'server' }, { waitFor: 'never' }]]);
    const session = settings.agent.start(step);
    // This is what is written down right after the start. For some seconds it is all that is known.
    const { traces } = session;
    try {
      expect(traces).toMatchObject({ system: thisSystem(), programs: [] });
      await spokeAs(script, 'server');
      expect(await ProgramTree.stopLeft(traces)).toEqual([]);
      expect(await stillRunning(script, 'server')).toBe(false);
      expect(await stillRunning(script, 'agent 1')).toBe(false);
    } finally {
      await session.stop('The test is over.');
    }
  });

  it('but not while another program still follows it', async () => {
    const { script, folder, step, open, received } = setUp([[{ waitFor: 'go on' }, ...done], done]);
    const first = open();
    const result = first.step(step);
    while (first.record.sessions[0]?.id === undefined) await soon();
    await expect(open().step(step)).rejects.toMatchObject({
      name: 'Problem',
      message: 'This run is already going on in another program.',
      next: `Wait until it is done, or end that program first. Its number is in ${join(folder, 'sessions.txt')}.`,
    });
    const text = () => readFileSync(join(folder, 'sessions.txt'), 'utf8');
    const line = `The program with the number ${process.pid} works on this run now.`;
    expect(text()).toContain(line);
    expect(await stillRunning(script, 'agent 1')).toBe(true);
    give(script, 'go on');
    expect(await result).toMatchObject({ outcome: 'done' });
    expect(received()).toHaveLength(1);
    expect(text()).not.toContain(line);
  });

  it.each<[string, ScriptedCall]>([
    ['a limit', [{ end: { failure: 'limit', reason: 'The limit is reached.' } }]],
    ['the next try after a crash', [{ exit: 1 }]],
  ])('nor while it only waits for %s', async (_, call) => {
    const { step, folder, settings, received } = setUp([call, done, done]);
    // The wait between two sessions lasts until the test ends it.
    const clock = new TestClock();
    const pass = clock.sleep;
    let isOver = false;
    clock.sleep = async (ms, signal) => {
      while (!signal && !isOver) await soon();
      return pass(ms, signal);
    };
    const first = new Run({ ...settings, clock });
    const result = first.step(step);
    while (first.record.sessions[0]?.parts[0]?.ended === undefined) await soon();
    const second = new Run({ ...settings, clock: new TestClock() });
    // Everybody can read the record in the meantime, and it does not say that something was interrupted.
    expect(second.record.sessions).toEqual(first.record.sessions);
    await expect(second.step(step)).rejects.toThrow('already going on in another program');
    await expect(second.step({ ...step, purpose: 'other' })).rejects.toThrow('already going on');
    expect(received()).toHaveLength(1);
    isOver = true;
    expect(await result).toMatchObject({ outcome: 'done', session: 1 });
    expect(received()).toHaveLength(2);

    // Now the run is free. The other one goes on with what is in the record now, and not with its old view.
    expect(await second.step({ ...step, purpose: 'other' })).toMatchObject({ session: 2 });
    const file = JSON.parse(readFileSync(join(folder, 'sessions.json'), 'utf8')) as RunRecord;
    expect(file.sessions.map(({ parts }) => parts.length)).toEqual([2, 1]);
  });

  it('and a stranger that has one of the numbers now is left alone', async () => {
    const { folder, script, step, open } = setUp([done]);
    const helper = join(root, 'test/scripted-agent/helper.ts');
    const before = Date.now() - 60_000;
    const stranger = spawn(process.execPath, [helper, script, 'stranger', 'child'], {
      ...{ stdio: 'ignore', windowsHide: true },
    });
    const { pid } = await spokeAs(script, 'stranger');
    // As if a program of the session had this number some time ago, and also the one that followed it.
    const traces = {
      ...{ system: thisSystem(), mark: 'made up' },
      programs: [{ pid, started: 1, parent: 1, name: 'node', seen: before }],
    };
    const store = new Store(folder);
    await store.open();
    store.write('traces', traces);
    store.close();
    expect(await open().step(step)).toMatchObject({ outcome: 'done' });
    expect(await stillRunning(script, 'stranger')).toBe(true);
    give(script, 'stranger may end');
    await once(stranger, 'exit');
  });
});

describe('Read-only sessions cannot edit', () => {
  it('A reviewer edits a file anyway, and the program ends before it has looked', async () => {
    const setup = setUp(
      [
        [
          { write: { 'a.txt': 'changed by the reviewer\n', 'new.txt': 'new\n' } },
          { start: 'server' },
          { waitFor: 'never' },
        ],
        [{ write: { 'second.txt': 'new\n' } }, ...done],
      ],
      { purpose: 'review', readOnly: true },
    );
    const { project, folder, step, open } = setup;
    await interrupt(setup, isKnown(setup, 'server'));
    expect(readFileSync(join(project, 'a.txt'), 'utf8')).toBe('changed by the reviewer\n');

    const result = await open().step(step);
    expect(result).toMatchObject({ outcome: 'done', setAside: ['a.txt', 'new.txt', 'second.txt'] });
    expect(readFileSync(join(project, 'a.txt'), 'utf8')).toBe('as it was\n');
    expect(git(project, 'status', '--porcelain')).toBe('');
    const kept = (number: number, name: string) =>
      readFileSync(join(folder, `001-review-set-aside-${number}`, name), 'utf8');
    expect(kept(1, 'a.txt')).toBe('changed by the reviewer\n');
    expect(kept(2, 'second.txt')).toBe('new\n');
    expect(readFileSync(join(folder, 'sessions.txt'), 'utf8')).toContain(
      'It may only read, and changed: a.txt, new.txt. This was put back.',
    );
  });

  it('and nothing goes on when the project of that session is gone', async () => {
    const setup = setUp([[{ start: 'server' }, { waitFor: 'never' }], done], {
      ...{ purpose: 'review', readOnly: true },
    });
    const { project, folder, step, open } = setup;
    await interrupt(setup, isKnown(setup, 'server'));
    // Somebody moved the project away, and works somewhere else now.
    const file = join(folder, 'before/project.json');
    const before = JSON.parse(readFileSync(file, 'utf8')) as object;
    const gone = `${project}-gone`;
    writeFileSync(file, JSON.stringify({ ...before, project: gone }));
    const { message, next } = needsOf(await open().step(step), folder);
    expect(message).toContain(`${gone} is not there any more, or another one is in its place`);
    expect(next).toBe(
      `Put the folder from before back to this place, and start the run again. If you do not need this any more, delete the folder ${join(folder, 'before')}, and start the run again.`,
    );
    // The same when something else is in its place.
    mkdirSync(gone);
    expect(needsOf(await open().step(step), folder).message).toBe(message);
    // The advice helps.
    rmSync(join(folder, 'before'), { recursive: true });
    expect(await open().step(step)).toMatchObject({ outcome: 'done' });
  });

  it('and whatever the run does next, the project is put back first', async () => {
    const calls: ScriptedCall[] = [
      [{ write: { 'a.txt': 'changed\n' } }, { start: 'server' }, { waitFor: 'never' }],
      done,
    ];
    const setup = setUp(calls, { purpose: 'review', readOnly: true });
    const { project, step, open } = setup;
    await interrupt(setup, isKnown(setup, 'server'));
    const run = open();
    const build = { purpose: 'build', prompt: 'Build it.', folder: step.folder };
    // Nothing of it belongs to this step, so only the record of the review says it.
    expect(await run.step(build)).toMatchObject({ outcome: 'done', setAside: [] });
    expect(readFileSync(join(project, 'a.txt'), 'utf8')).toBe('as it was\n');
    expect(run.record.sessions[0]?.setAside).toMatchObject([{ what: ['a.txt'] }]);
  });
});
