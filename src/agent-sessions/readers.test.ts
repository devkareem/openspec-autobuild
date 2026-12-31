// People and other programs look at the files of a run while it works. On Windows, whoever reads a file can
// keep others from changing it, so there these are the real commands that a person would use.
import { spawn } from 'node:child_process';
import {
  chmodSync,
  closeSync,
  existsSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { soon, TestClock } from '../../test/clock.js';
import { newFolder, root } from '../../test/helpers.js';
import { scriptedAdapter, writeScript } from '../../test/scripted-agent/index.js';
import type { ScriptedCall } from '../../test/scripted-agent/index.js';
import { give, waitFor } from '../../test/scripted-agent/play.js';
import { createAgent } from './adapter.js';
import type { Agent } from './contract.js';
import { Run } from './run.js';
import { Growing, show } from './shown.js';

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

  it('and a program that reads it never sees half of it', async () => {
    const folder = newFolder();
    const [program, person] = ['sessions.json', 'sessions.txt'].map((name) => join(folder, name));
    if (!program || !person) return;
    // Long and short in turn, so that a mix of both cannot be read.
    const write = (i: number) =>
      show(
        { file: program, text: JSON.stringify({ i, list: 'x'.repeat(i % 2 ? 30_000 : 10) }) },
        { file: person, text: `${i}` },
      );
    write(0);
    const module = pathToFileURL(join(root, 'dist/agent-sessions/run.js')).href;
    // Two read the file by themselves. Windows can refuse it to them in the moment in which it is replaced, and
    // says so. That is no half of a text, and they try again. The third one asks this program for the record,
    // and never gets an error.
    const code = (isOurs: boolean) => `
      import { existsSync, readFileSync } from 'node:fs';
      const { Run } = await import(${JSON.stringify(module)});
      const run = new Run({ agent: { name: 'x', secrets: {} }, folder: '.' });
      const read = () => ${isOurs ? 'run.record' : "JSON.parse(readFileSync('sessions.json', 'utf8'))"};
      const wrong = [];
      let [last, reads, refused] = [-1, 0, 0];
      console.log('reads');
      while (!existsSync('stop')) {
        try {
          const { i } = read();
          reads++;
          if (!(i >= last)) wrong.push('older than before, or something else: ' + i);
          last = i;
        } catch (error) {
          const isRefused = error.code === 'EPERM' && error.syscall === 'open';
          if (${windows && !isOurs} && isRefused) refused++;
          else wrong.push(String(error));
        }
      }
      console.log(JSON.stringify({ reads: reads > 0, wrong: wrong.slice(0, 5) }), refused);`;
    const readers = [false, false, true].map((isOurs) => {
      const child = spawn(process.execPath, ['--input-type=module', '-e', code(isOurs)], {
        ...{ cwd: folder, windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] },
      });
      let out = '';
      child.stdout.setEncoding('utf8').on('data', (text: string) => (out += text));
      const ended = new Promise<string>((resolve) =>
        child.once('close', () => {
          resolve(out);
        }),
      );
      const begun = new Promise((resolve) => child.stdout.once('data', resolve));
      return { ended, begun: Promise.race([begun, ended]) };
    });
    await Promise.all(readers.map(({ begun }) => begun));
    let shown = 0;
    for (let i = 1; i <= 1500; i++) {
      if (write(i)) shown++;
      if (i % 50 === 0) await soon();
    }
    writeFileSync(join(folder, 'stop'), '');
    for (const { ended } of readers)
      expect(await ended).toMatch(/^reads\n\{"reads":true,"wrong":\[\]\} \d+\n$/);
    // Readers can be in the way, but not all the time.
    expect(shown).toBeGreaterThan(0);
    expect(write(1501)).toBe(true);
    expect(readdirSync(folder).sort()).toEqual(['sessions.json', 'sessions.txt', 'stop']);
  });

  it.skipIf(!windows)('and whoever asks this program for the record waits for others', async () => {
    const { run, step, file } = setUp([[{ end: { text: 'Done.', cost: 1 } }]]);
    await run.step(step);
    // Nobody else may even read it now, as when it is just being replaced, only for longer.
    const code = `$h = [IO.File]::Open('${file('sessions.json')}', 'Open', 'Read', 'None'); 'held'; Start-Sleep 1; $h.Close()`;
    const reader = spawn('powershell', ['-NoProfile', '-Command', code], { windowsHide: true });
    await new Promise((resolve) => reader.stdout.once('data', resolve));
    const other = new Run({ agent: createAgent(scriptedAdapter('never used')), folder: file('.') });
    expect(other.record.sessions).toHaveLength(1);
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
    const { run, step, file, script, text } = setUp([lines(1)]);
    writeFileSync(file('sessions.json.new'), 'somebody else');
    chmodSync(file('sessions.json.new'), 0o444);
    const result = run.step(step);
    give(script, 'line 0 may come');
    expect(await result).toMatchObject({ outcome: 'done' });
    // It does not stay in the way either.
    expect(existsSync(file('sessions.json.new'))).toBe(false);
    expect(JSON.parse(text('sessions.json'))).toMatchObject({ state: { is: 'resting' } });
  });

  it('and as long as somebody has it open, programs see the old text and not a mix', () => {
    const folder = newFolder();
    const [program = '', person = ''] = ['x.json', 'x.txt'].map((name) => join(folder, name));
    const write = (text: string) => show({ file: program, text }, { file: person, text });
    expect(write('the first text, which is longer')).toBe(true);
    const fd = openSync(program, 'r');
    // Windows does not allow to replace it now, and the others do.
    expect(write('second')).toBe(!windows);
    const old = windows ? 'the first text, which is longer' : 'second';
    expect([program, person].map((file) => readFileSync(file, 'utf8'))).toEqual([old, 'second']);
    closeSync(fd);
    expect(write('third')).toBe(true);
    expect(readFileSync(program, 'utf8')).toBe('third');
    expect(readdirSync(folder)).toEqual(['x.json', 'x.txt']);
  });
});
