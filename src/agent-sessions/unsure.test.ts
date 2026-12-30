// These change a class for the whole test program, so they have a file of their own.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newFolder } from '../../test/helpers.js';
import { needsOf } from '../../test/reviewer.js';
import { receivedIn, scriptedAdapter, writeScript } from '../../test/scripted-agent/index.js';
import { createAgent } from './adapter.js';
import { ProgramTree, thisProgram } from './programs.js';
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
    const traces = { system: thisProgram().system, mark: 'made-up', programs: [] };
    const owner = { system: traces.system, pid: 0, at: 0, started: 0 };
    writeFileSync(join(folder, 'running.json'), JSON.stringify({ owner, traces }));
    const run = new Run({ agent: createAgent(scriptedAdapter(script)), folder });
    const step = { purpose: 'build', prompt: 'x', folder: newFolder() };
    const spy = vi.spyOn(ProgramTree, 'stopLeft').mockResolvedValue([left]);
    for (let start = 1; start <= 2; start++) {
      const { message } = needsOf(await run.step(step), folder);
      expect(message).toContain('some of its programs could not be stopped: 7 (made-up)');
      // The next start still knows where to look.
      expect(JSON.parse(readFileSync(join(folder, 'running.json'), 'utf8'))).toEqual({ traces });
    }
    expect(receivedIn(script)).toEqual([]);
    spy.mockRestore();
    expect(await run.step(step)).toMatchObject({ outcome: 'done' });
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
