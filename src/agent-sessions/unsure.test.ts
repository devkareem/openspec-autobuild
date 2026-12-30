// These change a class for the whole test program, so they have a file of their own.
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newFolder } from '../../test/helpers.js';
import { receivedIn, scriptedAdapter, writeScript } from '../../test/scripted-agent/index.js';
import { createAgent } from './adapter.js';
import { ProgramTree } from './programs.js';
import { Run } from './run.js';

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
    await expect(run.step(step)).rejects.toMatchObject({
      name: 'Problem',
      message: expect.stringContaining(why) as string,
    });
    spy.mockRestore();
    // The same program can go on, and makes sure first that nothing is left.
    for (const purpose of ['next', 'and one more'])
      expect(await run.step({ ...step, purpose })).toMatchObject({ outcome: 'done' });
    expect(run.record.state).toEqual({ is: 'resting' });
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
