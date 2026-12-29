import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { newFolder, root, sample, start } from '../../test/helpers.js';

const { version, bin } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
  version: string;
  bin: Record<string, string>;
};

it('is the program that the package names, and starts by itself on Linux and macOS', () => {
  expect(bin).toEqual({ 'openspec-autobuild': 'dist/cli/index.js' });
  expect(readFileSync(join(root, 'dist/cli/index.js'), 'utf8')).toMatch(
    /^#!\/usr\/bin\/env node\n/,
  );
});

it.each([['--help'], ['-h'], ['scan', '--help'], ['nonsense', '-h']])(
  'shows help: %s %s',
  async (...args) => {
    const { code, out, err } = await start(newFolder(), args);
    expect({ code, err }).toEqual({ code: 0, err: '' });
    for (const word of ['Usage:', 'scan', '--json', '--help', '--version', 'Exit codes:'])
      expect(out).toContain(word);
  },
);

it.each(['--version', '-v'])('shows its version: %s', async (option) => {
  expect(await start(newFolder(), [option])).toEqual({ code: 0, out: `${version}\n`, err: '' });
});

it.each([
  [['build'], 'There is no command "build".'],
  [['scan', 'a', 'b'], '"scan" takes no further words, such as "a b".'],
  [['--nonsense'], "Unknown option '--nonsense'."],
  [['scan', '-x'], "Unknown option '-x'."],
  [['--json=yes'], "Option '--json' does not take an argument."],
])('refuses %j with exit code 2', async (args, message) => {
  expect(await start(newFolder(), args)).toEqual({
    code: 2,
    out: '',
    err: `${message}\nNext: See what is possible with: openspec-autobuild --help\n`,
  });
});

it('answers a wrong command in JSON when a program asks', async () => {
  const { code, out, err } = await start(newFolder(), ['build', '--json']);
  expect({ code, err }).toEqual({ code: 2, err: '' });
  expect(JSON.parse(out)).toMatchObject({
    version: 1,
    error: { message: 'There is no command "build".' },
  });
});

it('ends quietly when nobody reads its answer to the end', async () => {
  const child = spawn(process.execPath, [join(root, 'dist/cli/index.js'), 'scan'], {
    cwd: sample('three-changes'),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.destroy();
  let err = '';
  child.stderr.on('data', (chunk: Buffer) => (err += chunk.toString()));
  const [code] = (await once(child, 'close')) as [number];
  expect({ code, err }).toEqual({ code: 0, err: '' });
});
