import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { claudeStandIn, readyCalls, recording } from '../../test/claude-code.js';
import { CODEX_HELP, codexComplaint, codexReadyCalls, codexStandIn } from '../../test/codex.js';
import { newFolder, programFolder, root, sample, start } from '../../test/helpers.js';
import { give } from '../../test/scripted-agent/play.js';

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
      'plan',
      'approve <code>',
      'copy',
      'clean',
      '--folder',
      '--pays',
      '--dollars',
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
  [['scan', '--pays', 'key'], 'The option "--pays" belongs to the commands "builder" and "plan".'],
  [['scan', '--dollars', '3'], 'The option "--dollars" belongs to the command "plan".'],
  [['plan', 'now'], '"plan" takes no further words, such as "now".'],
  [['plan', '--pays', 'me'], '"--pays" takes "sign-in" or "key", and not "me".'],
  [['plan', '--dollars', 'all'], '"--dollars" takes a number above zero, and not "all".'],
  [['plan', '--dollars', '0'], '"--dollars" takes a number above zero, and not "0".'],
  [['approve'], '"approve" needs the code that "openspec-autobuild plan" shows.'],
  [['approve', 'a1', 'b2'], '"approve" takes one code, and not "a1 b2".'],
  [['copy', 'here'], '"copy" takes no further words, such as "here".'],
  [['copy', '--folder='], '"--folder" needs the path of a folder.'],
  [['clean', '--folder', 'x'], 'The option "--folder" belongs to the command "copy".'],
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

const PROVEN =
  'One tiny session showed that it is signed in, continues a session, and gives a structured answer.';

/** What it says about each agent. The one that is known first comes first, so here they are in order. */
const answersIn = (out: string) => out.trimEnd().split('\n\n').sort();

/** Both agents, or one of them. Whatever is not in here is not on this computer. */
const builder = (stands: { programs: string }[], { args = [] as string[], env = {} } = {}) => {
  const path = stands.length ? stands.map(({ programs }) => programs) : [newFolder('empty')];
  return start(newFolder(), ['builder', ...args], path, env);
};

describe('builder', () => {
  const KEYS = { ANTHROPIC_API_KEY: 'made-up-key', CODEX_API_KEY: 'made-up-other' };
  const NO_CODEX = `Codex is not ready. Codex was not found on this computer.
Next: Install it as https://learn.chatgpt.com/docs/codex/cli says, and try again.`;

  it('shows that both agents are ready, who pays, and what Codex cannot do', async () => {
    const stands = [
      claudeStandIn({ calls: readyCalls() }),
      codexStandIn({ calls: codexReadyCalls() }),
    ];
    const { code, out, err } = await builder(stands, { env: KEYS });
    expect({ code, err }).toEqual({ code: 0, err: '' });
    const [first, second, ...others] = answersIn(out);
    expect(others).toEqual([]);
    expect(first).toBe(`Claude Code 2.1.358 is ready.
${PROVEN}
Your own sign-in in Claude Code pays. The API key in ANTHROPIC_API_KEY is not used.
This session: 0.01 dollars reported. That is its own estimate and not a bill.`);
    const lines = second?.split('\n') ?? [];
    expect(lines.slice(0, 4)).toEqual([
      'Codex 0.180.0 is ready.',
      PROVEN,
      'Your own sign-in in Codex pays, unless its settings name another provider. The API key in CODEX_API_KEY is not used.',
      'What this session cost is not known, because Codex does not report it.',
    ]);
    expect(lines[4]).toMatch(/ChatGPT plan.* See https:\/\/learn\.chatgpt\.com\/docs\/auth$/);
    expect(lines[5]).toBe('What Codex cannot do:');
    expect(lines[6]).toMatch(/^ {2}- It does not report what a session costs\./);
    expect(lines).toHaveLength(process.platform === 'win32' ? 10 : 9);
  });

  it('lets the keys pay when the person says so, and answers in JSON', async () => {
    const init = { apiKeySource: 'ANTHROPIC_API_KEY' };
    const stands = [
      claudeStandIn({ calls: readyCalls(init) }),
      codexStandIn({ calls: codexReadyCalls() }),
    ];
    const args = ['--pays', 'key', '--json'];
    const { code, out } = await builder(stands, { args, env: KEYS });
    expect(code).toBe(0);
    expect(JSON.parse(out)).toEqual({
      version: 1,
      builders: [
        {
          ...{ ready: true, name: 'Claude Code', version: '2.1.358', cost: 0.015, cannot: [] },
          pays: 'The API key in ANTHROPIC_API_KEY pays, and not your sign-in in Claude Code.',
        },
        {
          ...{ ready: true, name: 'Codex', version: '0.180.0' },
          cannot: expect.arrayContaining([expect.stringContaining('cost')]) as string[],
          pays: 'The API key in CODEX_API_KEY pays, and not your sign-in in Codex.',
        },
      ],
    });
    expect(out).not.toMatch(/made-up/);
  });

  it('names the commands for signing in, and asks for nothing', async () => {
    const notSignedIn = [codexComplaint('not-signed-in')];
    const stands = [
      claudeStandIn({ calls: [recording('not-signed-in', 1)] }),
      codexStandIn({ calls: notSignedIn, signedIn: 'Not logged in' }),
    ];
    const { code, out, err } = await builder(stands);
    expect({ code, err }).toEqual({ code: 1, err: '' });
    expect(answersIn(out)).toEqual([
      `Claude Code is not ready. Nobody is signed in to Claude Code on this computer.
Next: Sign in with: claude auth login. Then try again.`,
      `Codex is not ready. Nobody is signed in to Codex on this computer.
Next: Sign in with: codex login. Then try again.`,
    ]);
  });

  it('says in JSON too that none is ready', async () => {
    const { code, out, err } = await builder([], { args: ['--json'] });
    expect({ code, err }).toEqual({ code: 1, err: '' });
    expect(JSON.parse(out)).toMatchObject({
      version: 1,
      builders: [
        { ready: false, name: 'Claude Code', next: expect.stringContaining('https://') as string },
        { ready: false, name: 'Codex', next: expect.stringContaining('https://') as string },
      ],
    });
  });

  describe('Each agent is checked on its own', () => {
    it('Only one is installed', async () => {
      const { code, out, err } = await builder([claudeStandIn({ calls: readyCalls() })]);
      expect({ code, err }).toEqual({ code: 0, err: '' });
      const [first, second, ...others] = answersIn(out);
      expect(first).toMatch(/^Claude Code 2\.1\.358 is ready\.\n/);
      expect([second, ...others]).toEqual([NO_CODEX]);
    });

    it('One that does not answer keeps nobody from seeing the other one', async () => {
      const signs = newFolder('signs');
      const play = pathToFileURL(join(root, 'test/scripted-agent/play.ts')).href;
      const hangs = programFolder(
        'codex',
        `import { waitFor } from ${JSON.stringify(play)};
await waitFor(${JSON.stringify(signs)}, 'may answer');
console.log('What?');
`,
      );
      const { env, programs } = claudeStandIn({ calls: readyCalls() });
      const child = spawn(process.execPath, [join(root, 'dist/cli/index.js'), 'builder'], {
        ...{ cwd: newFolder(), stdio: ['ignore', 'pipe', 'inherit'] },
        env: { ...env, PATH: [programs, hangs].join(delimiter) },
      });
      let out = '';
      // Only when this is there, the other one may answer. So this never ends when both come together.
      child.stdout.on('data', (chunk: Buffer) => {
        out += chunk.toString();
        if (out.includes('Claude Code 2.1.358 is ready.')) give(signs, 'may answer');
      });
      expect(await once(child, 'close')).toEqual([0, null]);
      expect(out).toMatch(/^Claude Code 2\.1\.358 is ready\.\n[^]*\n\nCodex is not ready\./);
    });

    it('Only one is installed, and it is Codex', async () => {
      const { code, out } = await builder([codexStandIn({ calls: codexReadyCalls() })]);
      expect(code).toBe(0);
      const [first, second] = answersIn(out);
      expect(first).toMatch(
        /^Claude Code is not ready\. .* was not found on this computer\.\nNext: /,
      );
      expect(second).toMatch(/^Codex 0\.180\.0 is ready\.\n/);
    });

    it.each([
      [
        'is not signed in',
        { calls: [codexComplaint('not-signed-in')] },
        'Nobody is signed in to Codex on this computer.\nNext: Sign in with: codex login. Then try again.',
      ],
      [
        'is too old',
        { version: 'codex-cli 0.100.0', help: CODEX_HELP.slice(0, 1) },
        'Codex 0.100.0 is too old. It cannot show each step while it works, or decide without a person what is allowed, or give a structured answer. Version 0.180.0 or newer is needed.\nNext: Update it with: codex update',
      ],
      [
        'does something that nobody expected',
        { version: 'What?' },
        'Codex did not tell its version: What?\nNext: See if it works with: codex --version',
      ],
    ])('One of them %s', async (_, how, answer) => {
      const stands = [claudeStandIn({ calls: readyCalls() }), codexStandIn(how)];
      const { code, out, err } = await builder(stands);
      expect({ code, err }).toEqual({ code: 0, err: '' });
      const [first, second] = answersIn(out);
      expect(first).toMatch(/^Claude Code 2\.1\.358 is ready\.\n/);
      expect(second).toBe(`Codex is not ready. ${answer}`);
    });
  });
});
