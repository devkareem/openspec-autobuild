// These change a class for the whole test program, so they have a file of their own.
import { ChildProcess } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newFolder } from '../../test/helpers.js';
import { needsOf } from '../../test/reviewer.js';
import { receivedIn, scriptedAdapter, writeScript } from '../../test/scripted-agent/index.js';
import { give, waitFor } from '../../test/scripted-agent/play.js';
import { createAgent } from './adapter.js';
import { ProgramTree, thisSystem } from './programs.js';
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
    const traces = { system: thisSystem(), mark: 'made-up', programs: [] };
    writeFileSync(join(folder, 'running.json'), JSON.stringify({ program: 0, traces }));
    const run = new Run({ agent: createAgent(scriptedAdapter(script)), folder });
    const step = { purpose: 'build', prompt: 'x', folder: newFolder() };
    const spy = vi.spyOn(ProgramTree, 'stopLeft').mockResolvedValue([left]);
    for (let start = 1; start <= 2; start++) {
      const { message } = needsOf(await run.step(step), folder);
      expect(message).toContain('some of its programs could not be stopped: 7 (made-up)');
      // The next start still knows where to look.
      expect(JSON.parse(readFileSync(join(folder, 'running.json'), 'utf8'))).toEqual({
        program: process.pid,
        traces,
      });
    }
    expect(receivedIn(script)).toEqual([]);
    spy.mockRestore();
    expect(await run.step(step)).toMatchObject({ outcome: 'done' });
  });

  it('also when nobody can read what an interrupted session left', async () => {
    const script = newFolder('script');
    writeScript(script, [[{ end: { text: 'Done.', cost: 1 } }]]);
    const folder = newFolder('run');
    const file = join(folder, 'running.json');
    writeFileSync(file, '{"half":');
    const run = new Run({ agent: createAgent(scriptedAdapter(script)), folder });
    const step = { purpose: 'build', prompt: 'x', folder: newFolder() };
    for (let start = 1; start <= 2; start++) {
      const { message, next } = needsOf(await run.step(step), folder);
      expect(message).toContain('running.json cannot be read');
      expect(next).toContain('Then delete the file.');
      expect(readFileSync(file, 'utf8')).toBe('{"half":');
    }
    expect(receivedIn(script)).toEqual([]);
    rmSync(file);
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
