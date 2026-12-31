// People and other programs look at the files of a run while it works. On Windows, whoever reads a file can
// keep others from changing it, so there these are the real commands that a person would use.
import { spawn } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { soon, TestClock } from '../../test/clock.js';
import { newFolder } from '../../test/helpers.js';
import { scriptedAdapter, writeScript } from '../../test/scripted-agent/index.js';
import type { ScriptedCall } from '../../test/scripted-agent/index.js';
import { give, waitFor } from '../../test/scripted-agent/play.js';
import { createAgent } from './adapter.js';
import type { Agent } from './contract.js';
import { Run } from './run.js';
import { Growing } from './shown.js';

const windows = process.platform === 'win32';

/** A session that prints a line after each sign, and ends after the last one. */
const lines = (count: number): ScriptedCall => [
  ...Array.from({ length: count }, (_, i) => [
    { waitFor: `line ${i} may come` },
    { say: `line ${i}` },
  ]).flat(),
  { end: { text: 'Done.', cost: 1 } },
];

function setUp(calls: ScriptedCall[]) {
  const script = newFolder('script');
  writeScript(script, calls);
  const folder = join(newFolder('run'), 'sessions');
  const clock = new TestClock();
  const run = new Run({ agent: createAgent(scriptedAdapter(script)), folder, clock });
  const step = { purpose: 'build', prompt: 'x', folder: newFolder() };
  const file = (name: string) => join(folder, name);
  return {
    script,
    clock,
    run,
    step,
    file,
    text: (name: string) => readFileSync(file(name), 'utf8'),
  };
}

describe('Every session is recorded', () => {
  it.skipIf(!windows)('Reading what happened does not disturb it, whatever reads', async () => {
    const { script, run, step, file, text } = setUp([lines(9)]);
    let isOver = false;
    const result = run.step(step).finally(() => (isOver = true));
    await waitFor(script, 'agent 1 runs');
    const log = file('001-build.log');
    const all = ['001-build.log', '001-build.txt', 'sessions.json', 'sessions.txt', 'run.db'];
    // Some of these are refused by Windows, and that is well. Then they have not disturbed anybody either.
    const reads = all.flatMap((name) => [
      `Get-FileHash -LiteralPath '${file(name)}'`,
      `[IO.File]::ReadAllText('${file(name)}')`,
      `Get-Content -LiteralPath '${file(name)}'`,
      `Copy-Item -LiteralPath '${file(name)}' '${join(newFolder(), name)}'`,
    ]);
    // These hold a file for the rest of the session: nobody may write, or nobody may replace it, as with "tail -f".
    const holds = [
      `[IO.File]::Open('${file('sessions.json')}', 'Open', 'Read', 'Read')`,
      `[IO.File]::Open('${file('sessions.txt')}', 'Open', 'Read', 'ReadWrite')`,
    ];
    const code = `
      foreach ($try in 1..2) { ${reads.map((read) => `try { $null = ${read} } catch { }`).join('; ')} }
      try { Compress-Archive -LiteralPath '${log}' '${join(newFolder(), 'x.zip')}' } catch { }
      $held = @(${holds.join(', ')})
      [Console]::Out.WriteLine('holds')
      $null = [Console]::In.ReadLine()
      $held | ForEach-Object { $_.Close() }`;
    const reader = spawn('powershell', ['-NoProfile', '-Command', code], { windowsHide: true });
    const holding = new Promise((resolve) => reader.stdout.once('data', resolve));
    const isStopped = () => isOver;
    // Lines come while it reads, and while it holds.
    for (let i = 0; i < 9; i++) {
      if (i === 5) await holding;
      give(script, `line ${i} may come`);
      while (!isStopped() && !text('001-build.txt').includes(`line ${i}`)) await soon();
    }
    expect(await result).toMatchObject({ outcome: 'done', text: 'Done.' });
    for (let i = 0; i < 9; i++) expect(text('001-build.log')).toContain(`"line ${i}"`);
    // Whoever only follows the file sees that it is over.
    expect(text('sessions.txt')).toMatch(/^No session is running\./);
    reader.stdin.end('\n');
    await new Promise((resolve) => reader.once('exit', resolve));
    // What could not be shown then is shown by the next step.
    await run.step({ ...step, purpose: 'other', folder: join(step.folder, 'gone') });
    expect(JSON.parse(text('sessions.json'))).toMatchObject({ state: { is: 'paused' } });
  });

  it('and a log that nobody may write to is followed by a second one', async () => {
    const end: ScriptedCall = [
      { say: 'the first part' },
      { end: { failure: 'no money', reason: 'No credit.' } },
    ];
    const { run, step, file, text } = setUp([
      end,
      [{ say: 'the second part' }, { end: { text: 'Done.', cost: 1 } }],
    ]);
    await run.step(step);
    const held = ['001-build.log', '001-build.txt', 'sessions.txt', 'sessions.json'];
    for (const name of held) chmodSync(file(name), 0o444);
    expect(await run.step(step)).toMatchObject({ outcome: 'done', session: 1 });
    for (const name of held) chmodSync(file(name), 0o644);
    expect(run.record.sessions[0]).toMatchObject({
      logs: ['001-build.log', '001-build-2.log'],
      steps: ['001-build.txt', '001-build-2.txt'],
    });
    expect(text('001-build.log')).toContain('the first part');
    expect(text('001-build-2.log')).toContain('the second part');
    // The person learns where to look, and what the run does now.
    await run.step({ ...step, purpose: 'other', folder: join(step.folder, 'gone') });
    expect(text('sessions.txt')).toContain('Full log: 001-build.log, 001-build-2.log\n');
  });

  it('and each log that it names is there, also of a session that said nothing', async () => {
    const { run, step, file } = setUp([[{ exit: 1 }], [{ exit: 1 }], [{ exit: 1 }], [{ exit: 1 }]]);
    expect(await run.step(step)).toMatchObject({ outcome: 'failed' });
    for (const { logs, steps } of run.record.sessions)
      for (const name of [...logs, ...steps]) expect(existsSync(file(name)), name).toBe(true);
  });

  it('and the last state is there when somebody was just reading at the end', async () => {
    const { run, step, file, text, clock } = setUp([[{ end: { text: 'Done.', cost: 1 } }]]);
    const sleep = clock.sleep;
    let isRead = false;
    clock.sleep = async (ms, signal) => {
      // Nobody sleeps without a signal here, apart from whoever waits for a reader.
      if (!signal) chmodSync(file('sessions.txt'), 0o644);
      isRead ||= !signal;
      return sleep(ms, signal);
    };
    const result = run.step(step);
    while (!existsSync(file('sessions.txt'))) await soon();
    chmodSync(file('sessions.txt'), 0o444);
    expect(await result).toMatchObject({ outcome: 'done' });
    expect(isRead).toBe(true);
    expect(text('sessions.txt')).toMatch(/^No session is running\./);
  });

  it('and nothing is written to a file that is closed', () => {
    const folder = newFolder();
    const first = new Growing(folder, ['first.log']);
    first.add('one\n');
    first.close();
    // The system gives this one the number of the first.
    const second = new Growing(folder, ['second.log']);
    expect(() => {
      first.add('two\n');
    }).toThrow('closed');
    first.close();
    second.add('three\n');
    second.close();
    expect(readFileSync(join(folder, 'first.log'), 'utf8')).toBe('one\n');
    expect(readFileSync(join(folder, 'second.log'), 'utf8')).toBe('three\n');
  });

  it.skipIf(process.platform !== 'linux')('and no log stays open after a step', async () => {
    const { run, step, file } = setUp([[{ exit: 1 }], [{ end: { text: 'Done.', cost: 1 } }]]);
    await run.step(step);
    const broken: Agent = {
      ...createAgent(scriptedAdapter('never used')),
      start: () => {
        throw new Error('made up');
      },
    };
    const folder = file('.');
    await new Run({ agent: broken, folder }).step({ ...step, purpose: 'other' });
    const open = readdirSync('/proc/self/fd').flatMap((fd) => {
      try {
        return [readlinkSync(`/proc/self/fd/${fd}`)];
      } catch {
        return [];
      }
    });
    expect(open.filter((name) => name.startsWith(resolve(folder)))).toEqual([]);
  });

  it('while a file next to it that nobody can change is no reason to stop', async () => {
    const { run, step, file, script } = setUp([lines(1)]);
    writeFileSync(file('sessions.json.new'), 'somebody else');
    chmodSync(file('sessions.json.new'), 0o444);
    const result = run.step(step);
    give(script, 'line 0 may come');
    expect(await result).toMatchObject({ outcome: 'done' });
    chmodSync(file('sessions.json.new'), 0o644);
  });
});
