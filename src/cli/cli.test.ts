import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { claudeStandIn, readyCalls, recording } from '../../test/claude-code.js';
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
    for (const word of [
      'Usage:',
      'scan',
      'builder',
      '--pays',
      '--json',
      '--help',
      '--version',
      'Exit codes:',
    ])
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
  [['builder', 'now'], '"builder" takes no further words, such as "now".'],
  [['builder', '--pays', 'me'], '"--pays" takes "sign-in" or "key", and not "me".'],
  [['scan', '--pays', 'key'], 'The option "--pays" belongs to the command "builder".'],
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

describe('builder', () => {
  const KEY = 'made-up-key';

  it('shows that Claude Code is ready, and who pays', async () => {
    const stand = claudeStandIn({ calls: readyCalls() });
    const answer = await start(newFolder(), ['builder'], [stand.programs], {
      ANTHROPIC_API_KEY: KEY,
    });
    expect(answer).toEqual({
      ...{ code: 0, err: '' },
      out: `Claude Code 2.1.358 is ready.
One tiny session showed that it is signed in, continues a session, and gives a structured answer.
Your own sign-in in Claude Code pays. The API key in ANTHROPIC_API_KEY is not used.
This session: 0.01 dollars reported. That is its own estimate and not a bill.
`,
    });
  });

  it('lets the key pay when the person says so, and answers in JSON', async () => {
    const stand = claudeStandIn({ calls: readyCalls({ apiKeySource: 'ANTHROPIC_API_KEY' }) });
    const args = ['builder', '--pays', 'key', '--json'];
    const { code, out } = await start(newFolder(), args, [stand.programs], {
      ANTHROPIC_API_KEY: KEY,
    });
    expect(code).toBe(0);
    expect(JSON.parse(out)).toEqual({
      version: 1,
      builder: {
        ...{ name: 'Claude Code', version: '2.1.358', cost: 0.015 },
        pays: 'The API key in ANTHROPIC_API_KEY pays, and not your sign-in in Claude Code.',
      },
    });
    expect(out).not.toContain(KEY);
  });

  it('names the command for signing in, and asks for nothing', async () => {
    const stand = claudeStandIn({ calls: [recording('not-signed-in', 1)] });
    expect(await start(newFolder(), ['builder'], [stand.programs])).toEqual({
      ...{ code: 1, out: '' },
      err: 'Nobody is signed in to Claude Code on this computer.\nNext: Sign in with: claude auth login. Then try again.\n',
    });
  });
});
