// These change a class for the whole test program, so they have a file of their own.
import { ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newFolder } from '../../test/helpers.js';
import { needsOf } from '../../test/reviewer.js';
import { receivedIn, scriptedAdapter, writeScript } from '../../test/scripted-agent/index.js';
import { give, waitFor } from '../../test/scripted-agent/play.js';
import { createAgent } from './adapter.js';
import { ProgramTree, thisSystem } from './programs.js';
import { Run } from './run.js';
import { Growing } from './shown.js';
import { Store } from './store.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('A session whose programs may still be there has not ended', { concurrent: false }, () => {
  const left = { pid: 7, parent: 1, started: 1, name: 'made-up' };
  it.each<[string, () => ReturnType<ProgramTree['stop']>, string]>([
    [
      'because one could not be stopped',
      () => Promise.resolve({ found: [left], left: [left] }),
      'These programs could not be stopped: made-up (7)',
    ],
    [
      'because nobody could list them',
      () => Promise.reject(new Error('No list today.')),
      'No list today.',
    ],
  ])('%s', async (_, stop, why) => {
    const script = newFolder('script');
    const done = [{ end: { text: 'Done.', cost: 1 } }];
    writeScript(script, [done, done, done]);
    const folder = join(newFolder('run'), 'sessions');
    const run = new Run({ agent: createAgent(scriptedAdapter(script)), folder });
    const step = { purpose: 'build', prompt: 'x', folder: newFolder() };
    const spy = vi.spyOn(ProgramTree.prototype, 'stop').mockImplementation(stop);
    expect(needsOf(await run.step(step), folder).message).toContain(why);
    spy.mockRestore();
    // The same program can go on, and makes sure first that nothing is left.
    for (const purpose of ['next', 'and one more'])
      expect(await run.step({ ...step, purpose })).toMatchObject({ outcome: 'done' });
    expect(run.record.state).toEqual({ is: 'resting' });
  });

  it('also when it is from a program that has ended, and the record says so', async () => {
    const script = newFolder('script');
    writeScript(script, [[{ end: { text: 'Done.', cost: 1 } }]]);
    const folder = newFolder('run');
    const traces = { system: thisSystem(), mark: 'made-up', programs: [] };
    const store = new Store(folder);
    await store.open();
    store.write('traces', traces);
    store.close();
    const run = new Run({ agent: createAgent(scriptedAdapter(script)), folder });
    const step = { purpose: 'build', prompt: 'x', folder: newFolder() };
    const spy = vi.spyOn(ProgramTree, 'stopLeft').mockResolvedValue([left]);
    for (let start = 1; start <= 2; start++) {
      const { message } = needsOf(await run.step(step), folder);
      expect(message).toContain('some of its programs could not be stopped: 7 (made-up)');
      // The next start still knows where to look.
      await store.open();
      expect(store.read('traces')).toEqual(traces);
      store.close();
    }
    expect(receivedIn(script)).toEqual([]);
    spy.mockRestore();
    // As soon as they are gone, nobody looks for them again, also when nothing else works yet.
    needsOf(await run.step({ ...step, folder: join(step.folder, 'gone') }), folder);
    await store.open();
    expect(store.read('traces')).toBeUndefined();
    store.close();
    expect(await run.step(step)).toMatchObject({ outcome: 'done' });
  });

  it('and nobody waits forever for an agent that the system cannot end', async () => {
    const script = newFolder('script');
    writeScript(script, [[{ waitFor: 'the agent may end' }]]);
    const session = createAgent(scriptedAdapter(script)).start({
      prompt: 'x',
      folder: newFolder(),
    });
    await waitFor(script, 'agent 1 runs');
    vi.spyOn(ProgramTree.prototype, 'stop').mockResolvedValue({ found: [left], left: [left] });
    vi.spyOn(ChildProcess.prototype, 'kill').mockReturnValue(false);
    await session.stop('It showed no sign of life.');
    expect(await session.result).toMatchObject({
      ...{ ok: false, reason: 'It showed no sign of life.' },
      unsure: 'These programs could not be stopped: made-up (7)',
    });
    // It is still there, and ends now.
    give(script, 'the agent may end');
  });

  it('and one that nobody can follow does not even get its task', async () => {
    const script = newFolder('script');
    writeScript(script, [[{ start: 'server' }]]);
    vi.spyOn(ProgramTree.prototype, 'follow').mockResolvedValue(false);
    const session = createAgent(scriptedAdapter(script)).start({
      prompt: 'x',
      folder: newFolder(),
    });
    expect(await session.result).toMatchObject({
      ok: false,
      reason: 'Nobody could follow what it starts, so it did not get its task.',
    });
    expect(receivedIn(script)).toEqual([]);
  });
});

/** The last writing of a step that is done. */
const isAtRest = (value: unknown) =>
  value !== undefined && JSON.stringify(value).includes('"is":"resting"');

describe('The logs cannot be written, because the disk is full', { concurrent: false }, () => {
  it.each([
    ['in the middle of the session', '  I work.\n', 'other'],
    ['only at its end', '--- It is done.\n', 'done'],
  ])('%s, and the person learns why', async (_, last, outcome) => {
    const script = newFolder('script');
    const done = { end: { text: 'Done.', cost: 1 } };
    const isEnd = outcome === 'done';
    writeScript(script, [[{ say: 'I work.' }, isEnd ? done : { waitFor: 'never' }], [done]]);
    const folder = join(newFolder('run'), 'sessions');
    const run = () => new Run({ agent: createAgent(scriptedAdapter(script)), folder });
    // eslint-disable-next-line @typescript-eslint/unbound-method -- It is called with its object below.
    const real = Growing.prototype.add;
    vi.spyOn(Growing.prototype, 'add').mockImplementation(function (this: Growing, text) {
      if (text.endsWith(last)) throw new Error('ENOSPC: no space left on device, write');
      real.call(this, text);
    });
    const step = { purpose: 'build', prompt: 'x', folder: newFolder() };
    const first = run();
    const { message, next } = needsOf(await first.step(step), folder);
    vi.restoreAllMocks();
    expect(message).toBe(
      `The logs of this run in ${folder} cannot be written: ENOSPC: no space left on device, write.`,
    );
    expect(next).toContain('there is room on the disk');
    // It says how the session ended, and blames nothing else.
    const [part] = first.record.sessions[0]?.parts ?? [];
    expect(part).toMatchObject({ outcome, ended: expect.any(String) as string });
    if (!isEnd) expect(part?.reason).toBe('Its log could not be written.');
    // What was finished is not asked for again.
    expect(await run().step(step)).toMatchObject({ outcome: 'done', session: 1, text: 'Done.' });
    expect(receivedIn(script)).toHaveLength(isEnd ? 1 : 2);
  });

  it('nor the record at the very end, and then the answer stays for the next start', async () => {
    const script = newFolder('script');
    writeScript(script, [[{ end: { text: 'Done.', cost: 1 } }]]);
    const folder = join(newFolder('run'), 'sessions');
    const run = () => new Run({ agent: createAgent(scriptedAdapter(script)), folder });
    // eslint-disable-next-line @typescript-eslint/unbound-method -- It is called with its object below.
    const real = Store.prototype.write;
    let isFull = false;
    vi.spyOn(Store.prototype, 'write').mockImplementation(function (this: Store, name, value) {
      isFull ||= isAtRest(value) && receivedIn(script).length > 0;
      if (isFull && !isRepaired) throw new Error('database or disk is full');
      real.call(this, name, value);
    });
    let isRepaired = false;
    const step = { purpose: 'build', prompt: 'x', folder: newFolder() };
    await expect(run().step(step)).rejects.toThrow('database or disk is full');
    isRepaired = true;
    expect(await run().step(step)).toMatchObject({ outcome: 'done', session: 1, text: 'Done.' });
    expect(receivedIn(script)).toHaveLength(1);
    // The same when only the last writing fails, and the pause after it does not.
    isFull = isRepaired = false;
    let tries = 0;
    vi.restoreAllMocks();
    vi.spyOn(Store.prototype, 'write').mockImplementation(function (this: Store, name, value) {
      if (isAtRest(value) && receivedIn(script).length === 2 && ++tries === 1)
        throw new Error('held for a moment');
      real.call(this, name, value);
    });
    writeScript(script, [[], [{ end: { text: 'Second.', cost: 2 } }]]);
    const other = { ...step, purpose: 'other' };
    expect(needsOf(await run().step(other), folder).message).toContain('held for a moment');
    expect(await run().step(other)).toMatchObject({ outcome: 'done', text: 'Second.' });
    expect(receivedIn(script)).toHaveLength(2);
  });
});
