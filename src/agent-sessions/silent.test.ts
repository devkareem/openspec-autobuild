import { spawn } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { soon, TestClock } from '../../test/clock.js';
import { newFolder, root } from '../../test/helpers.js';
import { stillRunning } from '../../test/running.js';
import {
  receivedIn,
  scriptedAdapter,
  writeScript,
  type ScriptedCall,
} from '../../test/scripted-agent/index.js';
import { give, waitFor } from '../../test/scripted-agent/play.js';
import { createAgent } from './adapter.js';
import { HOUR } from './clock.js';
import { Run } from './run.js';

const LOOK = 30_000;
const done: ScriptedCall = [{ end: { text: 'Done.', cost: 1 } }];

function setUp(calls: ScriptedCall[], silentMinutes = 1) {
  const script = newFolder('script');
  writeScript(script, calls);
  const clock = new TestClock();
  const folder = newFolder('run');
  const run = new Run({
    ...{ agent: createAgent(scriptedAdapter(script)), folder, clock },
    limits: { silentMinutes },
  });
  const step = { purpose: 'build', prompt: 'Build it.', folder: newFolder() };
  const log = () =>
    readdirSync(folder)
      .filter((name) => name.endsWith('.log'))
      .map((name) => readFileSync(join(folder, name), 'utf8'))
      .join('');
  return { script, clock, run, step, log, received: () => receivedIn(script) };
}

describe('A silent session is stopped', () => {
  it('A session hangs', async () => {
    // The same program as those of the session, started by somebody else. It has to go on.
    const others = newFolder('others');
    const helper = join(root, 'test/scripted-agent/helper.ts');
    const other = spawn(process.execPath, [helper, others, 'server', 'child'], {
      ...{ stdio: 'ignore', windowsHide: true },
    });
    const { script, clock, run, step, received } = setUp([
      [
        { say: 'I start two servers.' },
        { start: 'server' },
        { start: 'orphan', orphan: true },
        { waitFor: 'never' },
      ],
      done,
    ]);
    const result = run.step(step);
    await waitFor(script, 'orphan runs');
    // One look while all of them are there. Then the program between the agent and the orphan ends.
    await clock.pass(LOOK);
    await clock.pass(0);
    give(script, 'the parent of orphan may end');
    await waitFor(script, 'the parent of orphan ends');
    expect(await stillRunning(script, 'server')).toBe(true);
    expect(await stillRunning(script, 'orphan')).toBe(true);
    await clock.passUntil(LOOK, () => run.record.sessions[0]?.parts[0]?.ended !== undefined);

    expect(await result).toMatchObject({ outcome: 'done', session: 1 });
    expect(await stillRunning(script, 'server')).toBe(false);
    expect(await stillRunning(script, 'orphan')).toBe(false);
    expect(await stillRunning(others, 'server')).toBe(true);
    expect(received()[1]).toMatchObject({ sessionId: 'session-1' });
    expect(received()[1]?.prompt).toContain('Look at the state of the work first');
    expect(run.record.sessions[0]?.parts[0]).toMatchObject({
      ...{ outcome: 'other', reason: 'It showed no sign of life for 1 minute.' },
    });
    // Its cost was never told, so the number is not the whole truth.
    expect(run.record.sessions[0]).toMatchObject({ cost: 1, costIsIncomplete: true });
    give(others, 'server may end');
    await new Promise((resolve) => other.once('exit', resolve));
  });

  it('but not one that waits for its service', async () => {
    const { script, clock, run, step, received } = setUp([
      [{ waits: 'the service is busy' }, { waitFor: 'the service answers' }, ...done],
    ]);
    const result = run.step(step);
    while (run.record.state.is !== 'waiting') await soon();
    // Each look counts for ten seconds at most, so this is much more than the one minute.
    for (let i = 0; i < 20; i++) await clock.pass(LOOK);
    expect(run.record.state.is).toBe('waiting');
    give(script, 'the service answers');
    expect(await result).toMatchObject({ outcome: 'done' });
    expect(received()).toHaveLength(1);
  });

  it('but only for as long as the agent said that it waits', async () => {
    // Claude Code says so before each short try, and a session can hang right after that.
    const { clock, run, step, received } = setUp([
      [{ waits: 'the service is busy', ms: 60_000 }, { waitFor: 'never' }],
      done,
    ]);
    const result = run.step(step);
    while (run.record.state.is !== 'waiting') await soon();
    const from = clock.now();
    await clock.passUntil(LOOK, () => run.record.sessions[0]?.parts[0]?.ended !== undefined);
    expect(clock.now() - from).toBeGreaterThanOrEqual(120_000);
    expect(await result).toMatchObject({ outcome: 'done', session: 1 });
    expect(run.record.sessions[0]?.parts[0]?.reason).toContain('no sign of life');
    expect(received()).toHaveLength(2);
  });

  it('and then the run pauses when the service does not come back', async () => {
    const { clock, run, step, received } = setUp([
      [{ waits: 'the service is busy' }, { waitFor: 'never' }],
      done,
    ]);
    const result = run.step(step);
    while (run.record.state.is !== 'waiting') await soon();
    await clock.pass(LOOK);
    clock.jump(26 * HOUR);
    await clock.pass(LOOK);
    expect(await result).toMatchObject({
      outcome: 'paused',
      needsYou: { message: expect.stringContaining('could not go on for 26 hours') as string },
    });
    expect(received()).toHaveLength(1);
  });

  it('nor one that could say nothing because the computer slept', async () => {
    const { script, clock, run, step, received } = setUp([[{ waitFor: 'go' }, ...done]], 3);
    const result = run.step(step);
    // Its first line has arrived, so nothing after this is a sign of life.
    while (run.record.sessions[0]?.id === undefined) await soon();
    await clock.pass(LOOK);
    clock.jump(9 * HOUR);
    await clock.pass(LOOK);
    await clock.pass(LOOK);
    give(script, 'go');
    expect(await result).toMatchObject({ outcome: 'done' });
    expect(received()).toHaveLength(1);
  });

  it('while each line is a sign of life', async () => {
    const calls: ScriptedCall[] = [
      [
        ...['1', '2', '3'].flatMap((sign) => [
          { waitFor: sign },
          { print: `still here ${sign}\n` },
        ]),
        ...done,
      ],
    ];
    const { script, clock, run, step, log, received } = setUp(calls);
    const result = run.step(step);
    for (const sign of ['1', '2', '3']) {
      await clock.pass(LOOK);
      give(script, sign);
      while (!log().includes(`still here ${sign}`)) await soon();
    }
    expect(await result).toMatchObject({ outcome: 'done' });
    expect(received()).toHaveLength(1);
  });
});
