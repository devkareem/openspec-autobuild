import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { newFolder, programFolder, put, root } from '../../test/helpers.js';
import { LONGEST, run, whyItFailed } from './index.js';

const windows = process.platform === 'win32';
const nameOf = (program: string) => (windows ? `${program}.cmd` : program);

it('passes on folders with special characters, output and exit code', async () => {
  const folder = newFolder("It's (é) 計画 & 100% %PATH% ^x");
  const file = join(
    programFolder(
      'say',
      'console.log(process.cwd(), process.argv.slice(2).join("|")); console.error("no"); process.exitCode = 3;',
    ),
    nameOf('say'),
  );
  expect(await run(file, ['list', '--json'], { cwd: folder })).toEqual({
    code: 3,
    out: `${folder} list|--json\n`,
    err: 'no\n',
  });
});

it('keeps a character that arrives in two pieces', async () => {
  const script =
    'process.stdout.write(Buffer.from([0xe8, 0xa8])); setTimeout(() => process.stdout.write(Buffer.from([0x88])), 50)';
  const { out } = await run(process.execPath, ['-e', script], { cwd: newFolder() });
  expect(out).toBe('\u8a08');
});

it('gives the program something to read, or nothing at all', async () => {
  const repeat = 'process.stdin.pipe(process.stdout)';
  const file = join(programFolder('repeat', repeat), nameOf('repeat'));
  const input = '{"text":"計画 & 100%"}\n'.repeat(20_000);
  expect((await run(file, [], { cwd: newFolder(), input })).out).toBe(input);
  expect(await run(file, [], { cwd: newFolder() })).toEqual({ code: 0, out: '', err: '' });
  // A program that ends before it has read everything is no failure.
  const early = await run(process.execPath, ['-e', 'process.exit(3)'], { cwd: newFolder(), input });
  expect(early.code).toBe(3);
});

it('refuses what the command line of Windows would change', async () => {
  const settings = { cwd: newFolder() };
  // Nobody knows what this one starts, so it needs the command line.
  const file = join(newFolder(), 'x.cmd');
  put(file, '@echo %*\r\n');
  await expect(run(file, ['a & b'], settings)).rejects.toThrow('cannot be given');
  await expect(run(file, ['%PATH%'], settings)).rejects.toThrow('cannot be given');
  await expect(run(file, [], { cwd: '\\\\server\\share' })).rejects.toThrow('network folder');
});

it('starts what npm has installed directly, so that every text arrives as it is', async () => {
  const say = 'console.log(JSON.stringify(process.argv.slice(2)));';
  const file = join(programFolder('say', say), nameOf('say'));
  const args = ['a & b', '%PATH%', '"x" ^', 'é 計', ''];
  const { out } = await run(file, args, { cwd: newFolder() });
  expect(JSON.parse(out)).toEqual(args);
});

// Node prints the place in the code first, and the reason some lines later. These are real crashes.
it.each([
  ["throw new Error('The disk is full');", 'Error: The disk is full'],
  [
    "import 'missing-package';",
    /^Error \[ERR_MODULE_NOT_FOUND\]: Cannot find package 'missing-package'/,
  ],
  ['const = 5;', "SyntaxError: Unexpected token '='"],
  ["Promise.reject(new TypeError('no such thing'));", 'TypeError: no such thing'],
  ["throw 'only a text';", 'only a text'],
  [
    "process.emitWarning('old'); setTimeout(() => { throw new RangeError('too far'); }, 20);",
    'RangeError: too far',
  ],
])('says why a program of Node crashed: %s', async (script, reason) => {
  const file = join(newFolder(), 'crash.mjs');
  put(file, script);
  const answer = await run(process.execPath, [file], { cwd: newFolder() });
  expect(answer.code).not.toBe(0);
  if (typeof reason === 'string') expect(whyItFailed(answer)).toBe(reason);
  else expect(whyItFailed(answer)).toMatch(reason);
});

it.each([
  ['\n---\n  Error: x\n at y', 'Error: x'],
  ['fatal: not a git repository\n', 'fatal: not a git repository'],
  ['(node:1) Warning: old\nerror: unknown option\n', 'error: unknown option'],
  ['<--- Last few GCs --->\n\nFATAL ERROR: heap is full\n', 'FATAL ERROR: heap is full'],
  ['Something else\nand more', 'Something else'],
  ['', 'it ended with code 5 and said nothing'],
])('finds the reason in %j', (err, reason) => {
  expect(whyItFailed({ code: 5, out: '', err })).toBe(reason);
});

describe('A program that hangs', () => {
  it('is stopped after a while, also when something that it started holds on to its output', async () => {
    const cwd = newFolder();
    // The second one goes on for some seconds and has the same output.
    const second = `setTimeout(() => {}, 5000)`;
    const first = `
      import { spawn } from 'node:child_process';
      import { appendFileSync } from 'node:fs';
      const options = { stdio: 'inherit', detached: true, windowsHide: true };
      spawn(process.execPath, ['-e', ${JSON.stringify(second)}], options).unref();
      setInterval(() => appendFileSync('alive', '.'), 50);
      setTimeout(() => process.exit(), 600000);`;
    // As npm installs it. On Windows, that is a batch file, and it is the program behind it that hangs.
    const file = join(programFolder('hangs', first), nameOf('hangs'));
    const line = `This program gave no answer for 1 seconds: ${file} --version`;
    await expect(run(file, ['--version'], { cwd, longest: 1000 })).rejects.toMatchObject({
      ...{ name: 'Problem', message: expect.stringContaining(line) as string },
      next: 'Start it yourself in the same folder, and see what stops it. Then try again.',
    });
    // It has ended, so the file does not grow any more. The system can need a moment for that.
    const size = () => statSync(join(cwd, 'alive'), { throwIfNoEntry: false })?.size ?? 0;
    for (let before = -1; before !== size();) {
      before = size();
      await sleep(1000);
    }
  });

  it('while one that answers does not keep this program waiting', () => {
    const module = pathToFileURL(join(root, 'dist/programs/index.js')).href;
    const code = `
      const { run } = await import(${JSON.stringify(module)});
      console.log((await run(process.execPath, ['-v'], { cwd: '.' })).out.trim());`;
    const args = ['--input-type=module', '-e', code];
    // Far less than the time after which a program that hangs is stopped.
    const answer = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: LONGEST / 3 });
    expect([answer.stdout.trim(), answer.status]).toEqual([process.version, 0]);
  });

  it('and nobody waits longer than some minutes when nothing else is said', () => {
    expect(LONGEST).toBeLessThanOrEqual(5 * 60_000);
  });
});
