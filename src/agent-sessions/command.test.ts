import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TestClock } from '../../test/clock.js';
import { newFolder, put, root } from '../../test/helpers.js';
import { spokeAs, stillRunning } from '../../test/running.js';
import { give, waitFor } from '../../test/scripted-agent/play.js';
import { MINUTE } from './clock.js';
import { runCommand, type CommandSettings } from './command.js';
import { atRest } from './interrupted.js';

const node = `"${process.execPath}"`;
const HELPER = join(root, 'test/scripted-agent/helper.ts');

/** Runs a script as a command, in a folder with letters that shells and consoles like to lose. */
function running(text: string, more: Partial<CommandSettings> = {}) {
  const [folder, place, signs] = [
    newFolder("It's (é) 計画"),
    newFolder('place'),
    newFolder('signs'),
  ];
  put(
    join(folder, 'do it.mjs'),
    `import { spawn } from 'node:child_process';
import { waitFor } from ${JSON.stringify(pathToFileURL(join(root, 'test/scripted-agent/play.ts')).href)};
const signs = ${JSON.stringify(signs)};
const helper = (how = {}) => spawn(process.execPath, [${JSON.stringify(HELPER)}, signs, 'helper', 'child'], { stdio: 'ignore', windowsHide: true, detached: true, ...how }).unref();
${text}`,
  );
  const settings: CommandSettings = {
    ...{ command: `${node} "do it.mjs"`, folder, env: process.env, longest: 10 * MINUTE },
    ...{ place, log: 'tests.log', hide: (line: string) => line, ...more },
  };
  return { settings, signs, ran: () => runCommand(settings) };
}

describe('runs a command of the project', () => {
  it('that passes, with all that it printed in order and in its log', async () => {
    const { ran, settings } = running(
      `console.log('\\u001b[32mfür 計画\\u001b[39m'); console.log('10%\\r100%'); process.stdout.write('the end');`,
    );
    const result = await ran();
    expect(result).toMatchObject({ outcome: 'passed', code: 0, left: [] });
    // Colors are for a terminal, and nobody wants to see all steps of a progress.
    expect(result.end).toEqual(['für 計画', '100%', 'the end']);
    expect(result.took).toBeGreaterThan(0);
    expect(result.log).toBe(join(settings.place, 'tests.log'));
    expect(readFileSync(result.log, 'utf8')).toContain('für 計画');
    // The next one with this name has its own log.
    await ran();
    expect(readFileSync(result.log, 'utf8').match(/the end/g)).toHaveLength(1);
  });

  it('that writes two bytes for each sign, as some do on Windows', async () => {
    const seen: string[] = [];
    const { ran } = running(
      `const write = (text) => process.stdout.write(Buffer.from(text, 'utf16le'));
write('\\ufeffthe shop\\r\\n'); write('\\u001b[32mis gr\\u00fcn\\u001b[39m\\r\\n'); process.stdout.write('the end\\n');`,
      {
        hide: (line) => {
          seen.push(line);
          return line.replace('the shop', 'hidden');
        },
      },
    );
    const { end, log } = await ran();
    expect(seen.map((line) => line.trim())).toEqual([
      '\ufffd\ufffdthe shop',
      'is gr\ufffdn',
      'the end',
    ]);
    expect(end).toEqual(['\ufffd\ufffdhidden', 'is gr\ufffdn', 'the end']);
    expect(readFileSync(log, 'utf8')).not.toMatch(/shop|\0/);
  });

  it('through the shell of this system, in its folder, and with only these variables', async () => {
    const first = running(
      `console.log(process.cwd() === ${JSON.stringify('FOLDER')}, process.env.SHOP, process.env.CLAUDECODE);`,
      { env: { ...process.env, SHOP: 'a & b', CLAUDECODE: '1' } },
    );
    const { folder } = first.settings;
    const file = join(folder, 'do it.mjs');
    writeFileSync(file, readFileSync(file, 'utf8').replace('"FOLDER"', JSON.stringify(folder)));
    const command = `echo one&& ${node} "do it.mjs" && echo "two % three"`;
    const { end, outcome } = await runCommand({ ...first.settings, command });
    expect(outcome).toBe('passed');
    expect(end.map((line) => line.replaceAll('"', ''))).toEqual([
      'one',
      'true a & b undefined',
      'two % three',
    ]);
  });

  it('that fails, with its code and its last lines', async () => {
    // Errors and other lines stay in their order.
    const { ran } = running(
      `for (let i = 1; i <= 100; i++) console[i % 2 ? 'log' : 'error']('line ' + i); console.log('x'.repeat(1000)); process.exitCode = 7;`,
    );
    const { outcome, code, end, log } = await ran();
    expect({ outcome, code }).toEqual({ outcome: 'failed', code: 7 });
    expect(end).toHaveLength(30);
    expect(end.slice(0, -1)).toEqual(Array.from({ length: 29 }, (_, i) => `line ${i + 72}`));
    expect(end.at(-1)).toHaveLength(300);
    expect(readFileSync(log, 'utf8').split('\n')[0]).toBe('line 1');
  });

  it('that is not there, or has no folder', async () => {
    const { settings } = running('');
    const missing = await runCommand({ ...settings, command: 'no-such-program-here --x' });
    expect(missing.outcome).toBe('failed');
    expect(missing.end.join(' ')).toContain('no-such-program-here');
    const nowhere = await runCommand({ ...settings, folder: join(settings.folder, 'gone') });
    expect(nowhere).toMatchObject({ outcome: 'failed', code: null });
    expect(nowhere.end.join(' ')).toContain('gone is not there.');
  });

  it('that asks somebody, and nobody is there', async () => {
    const { ran } = running(
      `let text = ''; for await (const piece of process.stdin) text += piece; console.log('got "' + text + '"');`,
    );
    expect(await ran()).toMatchObject({ outcome: 'passed', end: ['got ""'] });
  });

  it('and hides what its caller wants to have hidden, also in the log', async () => {
    const { ran } = running(`console.log(process.env.SHOP, 'made-up-word');`, {
      env: { ...process.env, SHOP: 'made-up-word' },
      hide: (line) => line.replaceAll('made-up-word', '[hidden]'),
    });
    const { end, log } = await ran();
    expect(end).toEqual(['[hidden] [hidden]']);
    expect(readFileSync(log, 'utf8')).not.toContain('made-up');
  });

  it('also when a color stands in the middle of it, or right before it', async () => {
    const { ran } = running(
      `console.log('made\\u001b[31m-up-\\u001b[39mword'); console.log("name: \\u001b[32m'test'\\u001b[39m test");`,
      {
        hide: (line) =>
          line.replaceAll('made-up-word', '[hidden]').replace(": 'test'", ': [hidden]'),
      },
    );
    const { end, log } = await ran();
    expect(end).toEqual(['[hidden]', 'name: [hidden] test']);
    expect(readFileSync(log, 'utf8')).toBe(`${end.join('\n')}\n`);
  });
});

describe('writes its log', () => {
  it('only up to a limit, and still gives back the last lines', async () => {
    const { ran } = running(`for (let i = 1; i <= 2000; i++) console.log('line ' + i);`, {
      longestLog: 1000,
    });
    const { outcome, end, log } = await ran();
    expect([outcome, end.at(-1)]).toEqual(['passed', 'line 2000']);
    const text = readFileSync(log, 'utf8');
    expect(text.length).toBeLessThan(1100);
    expect(text).toMatch(/^line 1\n[^]*\n… The log ends here, because it is too long\.\n$/);
  });

  it('also when a line has no end, and then without this line', async () => {
    // Only a part of a secret could be at the place where such a line is cut, and nobody would find that.
    const { ran } = running(
      `console.log('first'); for (let i = 0; i < 40; i++) process.stdout.write('.'.repeat(100_000)); console.log(); console.log('last');`,
    );
    const { outcome, end, log } = await ran();
    const all = ['first', '… This line is left out, because it is too long.', 'last'];
    expect([outcome, end]).toEqual(['passed', all]);
    expect(readFileSync(log, 'utf8')).toBe(`${all.join('\n')}\n`);
  });

  it('into another file when somebody has the old one open and does not let go of it', async () => {
    const { ran, settings } = running(`console.log('new');`);
    // A folder with something in it stands for that, because this cannot be removed either, on every system.
    put(join(settings.place, 'tests.log/x'), 'x');
    const { log, outcome } = await ran();
    expect(outcome).toBe('passed');
    expect(log).toMatch(/tests-\w{4}\.log$/);
    expect(readFileSync(log, 'utf8')).toBe('new\n');
  });
});

describe('ends everything that it started, and nothing else', () => {
  it('when it hangs', async () => {
    const stranger = newFolder('signs');
    spawn(process.execPath, [HELPER, stranger, 'stranger', 'child'], {
      ...{ stdio: 'ignore', windowsHide: true },
    });
    await spokeAs(stranger, 'stranger');
    const clock = new TestClock();
    const { ran, signs } = running(`helper(); await waitFor(signs, 'nobody says this');`, {
      ...{ longest: 20 * MINUTE, clock },
    });
    const result = ran();
    await spokeAs(signs, 'helper');
    await clock.pass(20 * MINUTE - 1);
    expect(await stillRunning(signs, 'helper')).toBe(true);
    await clock.pass(1);
    expect((await result).outcome).toBe('too long');
    expect(await stillRunning(signs, 'helper')).toBe(false);
    expect(await stillRunning(stranger, 'stranger')).toBe(true);
    give(stranger, 'stranger may end');
  });

  it('when it leaves a server running, and says so', async () => {
    const { ran, signs } = running(`helper(); await waitFor(signs, 'helper runs');`);
    const { outcome, left } = await ran();
    expect(outcome).toBe('passed');
    expect(left).toEqual([expect.stringMatching(/^node.* \(\d+\)$/i)]);
    expect(await stillRunning(signs, 'helper')).toBe(false);
  });

  it('when somebody stops it, also before it begins', async () => {
    const stop = new AbortController();
    const { ran, signs } = running(`helper(); await waitFor(signs, 'nobody says this');`, {
      signal: stop.signal,
    });
    const result = ran();
    await spokeAs(signs, 'helper');
    stop.abort();
    expect((await result).outcome).toBe('stopped');
    expect(await stillRunning(signs, 'helper')).toBe(false);
    const late = running(`await import('node:fs').then((fs) => fs.writeFileSync('ran.txt', ''));`, {
      signal: stop.signal,
    });
    expect((await late.ran()).outcome).toBe('stopped');
    expect(existsSync(join(late.settings.folder, 'ran.txt'))).toBe(false);
  });

  it('when this program itself was ended meanwhile, with the next start', async () => {
    const { settings, signs } = running(`helper(); await waitFor(signs, 'nobody says this');`);
    const { env, hide, ...rest } = settings;
    expect([env, hide('x')]).toEqual([process.env, 'x']);
    const program = join(newFolder('program'), 'start.mjs');
    const built = pathToFileURL(join(root, 'dist/agent-sessions/index.js')).href;
    put(
      program,
      `import { runCommand } from ${JSON.stringify(built)};\nawait runCommand({ ...${JSON.stringify(rest)}, env: process.env, hide: (line) => line });\n`,
    );
    const child = spawn(process.execPath, [program], { stdio: 'ignore', windowsHide: true });
    await waitFor(signs, 'helper runs');
    // By then it was written down what belongs to the command. Until that, only its mark is known.
    const busy = await runCommand(settings).catch((error: unknown) => error);
    expect(String(busy)).toContain('Another program runs the commands of this project now.');
    child.kill('SIGKILL');
    await once(child, 'close');
    await atRest(settings.place, () => Promise.resolve());
    expect(await stillRunning(signs, 'helper')).toBe(false);
  });
});
