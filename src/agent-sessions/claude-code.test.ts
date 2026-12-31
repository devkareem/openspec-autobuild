import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  claude,
  claudeStandIn,
  HELP,
  readyCalls,
  recordedLines,
  recording,
} from '../../test/claude-code.js';
import { follow } from '../../test/agent-contract.js';
import { newFolder } from '../../test/helpers.js';
import type { Play } from '../../test/scripted-agent/play.js';
import { claudeCode, type ClaudeCodeSettings } from './claude-code.js';
import { ClaudeOutput } from './claude-output.js';
import type { Failure, Task } from './contract.js';

const task = (more: Partial<Task> = {}): Task => ({
  ...{ prompt: 'Say hello.', folder: newFolder() },
  ...more,
});

async function argsOf(more: Partial<Task>, settings: ClaudeCodeSettings = {}, session?: string) {
  const stand = claudeStandIn({ calls: [[...claude.init(), ...claude.result()]] });
  const agent = claudeCode({ env: stand.env, ...settings });
  const open = session === undefined ? agent.start : agent.continue.bind(agent, session);
  await follow((l) => open(task(more), l));
  return stand.received()[0]?.args.join(' ') ?? '';
}

describe('Claude Code is started', () => {
  it('so that it works without a person and shows each step', async () => {
    const args = await argsOf({ name: 'Build it' });
    expect(args).toMatch(
      /^--print --output-format stream-json --verbose --permission-mode auto --permission-prompts none --session-id [\da-f-]{36} --name Build it$/,
    );
    // The prompt is not among them, because Windows allows only short command lines.
    expect(args).not.toContain('Say hello.');
  });

  it('with the session to continue, and with the model and options of the plan', async () => {
    const id = '00000000-0000-4000-8000-000000000001';
    const settings = { model: 'haiku', options: ['--strict-mcp-config'] };
    const args = await argsOf({ readOnly: true, budget: 2.5, name: 'x' }, settings, id);
    expect(args).toContain(
      ` --resume ${id} --model haiku --max-budget-usd 2.5 --strict-mcp-config `,
    );
    expect(args).toMatch(/ --disallowedTools Edit Write NotebookEdit$/);
    expect(args).not.toMatch(/--session-id|--name/);
  });

  it('without the variables of an outer session, and with those of the person', async () => {
    const outer = {
      ...{ CLAUDECODE: '1', CLAUDE_CODE_CHILD_SESSION: '1', CLAUDE_CODE_SESSION_ID: 'outer' },
      ...{ CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_CODE_MESSAGING_TOKEN: 'x', CLAUDE_PID: '1' },
      ...{ AI_AGENT: 'claude', CLAUDE_EFFORT: 'max', CLAUDE_CODE_EXECPATH: 'x' },
      // Another agent can have started this program too.
      ...{ CODEX_THREAD_ID: 'outer', CODEX_CI: '1' },
    };
    const own = {
      ...{ CLAUDE_CODE_OAUTH_TOKEN: 'made-up-token', CLAUDE_CONFIG_DIR: newFolder('config') },
      ...{ CLAUDE_CODE_USE_BEDROCK: '0', CLAUDE_CODE_GIT_BASH_PATH: 'x', MY_OWN: 'y' },
    };
    const stand = claudeStandIn({ calls: [claude.result()], env: { ...outer, ...own } });
    await follow((l) => claudeCode({ env: stand.env }).start(task(), l));
    const env = stand.received()[0]?.env ?? {};
    expect(env).toMatchObject(own);
    expect(Object.keys(env).filter((name) => name in outer)).toEqual([]);
  });

  it('and is looked for anew at each start, because it updates itself', async () => {
    const stand = claudeStandIn({ calls: [claude.result()] });
    const env = { ...stand.env, PATH: newFolder('empty') };
    const agent = claudeCode({ env });
    const start = task();
    // Windows would look into the folder of the project first, when it only got the name.
    for (const name of ['claude', 'claude.exe'])
      copyFileSync(process.execPath, join(start.folder, name));
    delete process.env.NoDefaultCurrentDirectoryInExePath;
    const { result } = await follow((l) => agent.start(start, l));
    expect(result).toEqual({
      ...{ ok: false, failure: 'other', text: '', cost: undefined },
      reason: 'Claude Code was not found on this computer.',
      next: 'Install it as https://code.claude.com/docs/en/setup says, and try again.',
    });
    env.PATH = stand.programs;
    expect((await follow((l) => agent.start(task(), l))).result.ok).toBe(true);
  });
});

/** Reads messages without a program, because only their meaning is tested here. */
function read(plays: Play[], more: { errors?: string; schema?: object; pays?: 'key' } = {}) {
  const output = new ClaudeOutput(
    more.schema ? { schema: more.schema } : {},
    more.pays ?? 'sign-in',
  );
  for (const play of plays) if ('print' in play) output.read(play.print);
  return output.result({ code: 1, errors: more.errors ?? '' });
}

describe('The recorded session', () => {
  it('that was continued twice is read as it was', () => {
    const lines = ['first', 'second', 'third'].map((name) => {
      const output = new ClaudeOutput({}, 'sign-in');
      const events = recordedLines(name).flatMap((line) => output.read(line));
      return { id: output.id, events, result: output.result({ code: 0, errors: '' }) };
    });
    expect(new Set(lines.map(({ id }) => id)).size).toBe(1);
    expect(lines.map(({ events }) => events.filter(({ kind }) => kind !== 'working'))).toEqual([
      [
        { kind: 'tool', name: 'Write', about: 'C:\\work\\trial\\hello.txt' },
        {
          kind: 'text',
          text: 'I created hello.txt in the project folder containing the word "hello".',
        },
      ],
      [
        { kind: 'tool', name: 'Bash', about: 'Print one two three' },
        { kind: 'text', text: 'It printed: `one two three`' },
      ],
      [
        {
          kind: 'text',
          text: '`hello.txt` contains the word "hello". The command printed three words: one, two, and three.',
        },
        { kind: 'tool', name: 'StructuredOutput', about: '' },
      ],
    ]);
    expect(lines.map(({ result }) => [result.ok, result.cost])).toEqual([
      [true, 0.00766103],
      [true, 0.0084743],
      [true, 0.01628963],
    ]);
    expect(lines[2]?.result).toMatchObject({ data: { word: 'hello', count: 3 } });
  });

  it('has its costs with everything before, and that is what docs/FACTS.md says', () => {
    const results = ['first', 'second', 'third'].map(
      (name) =>
        JSON.parse(recordedLines(name).at(-1) ?? '') as {
          total_cost_usd: number;
          model_usage_since_last_result: Record<string, { costUSD: number }>;
        },
    );
    let sum = 0;
    for (const { total_cost_usd: total, model_usage_since_last_result: own } of results) {
      sum += Object.values(own)[0]?.costUSD ?? 0;
      expect(total).toBeCloseTo(sum, 8);
    }
  });
});

describe('Every way to end early has its kind', () => {
  // The texts are those that https://code.claude.com/docs/en/errors names.
  const built = (category: string, text: string) => claude.fails(category, text);
  it.each<[string, Failure, Play[]]>([
    ['recorded: too many requests', 'limit', recording('too-many-requests')],
    ['recorded: overloaded', 'limit', recording('overloaded')],
    ['recorded: an error of the server', 'limit', recording('server-error')],
    ['recorded: no connection', 'limit', recording('no-connection')],
    ['recorded: no credit', 'no money', recording('no-credit')],
    ['recorded: payment required', 'no money', recording('payment-required')],
    ['recorded: spend limit', 'no money', recording('spend-limit')],
    ['recorded: not signed in', 'refused', recording('not-signed-in')],
    ['recorded: a wrong key', 'refused', recording('wrong-key')],
    ['recorded: organization disabled', 'refused', recording('organization-disabled')],
    ['recorded: unknown model', 'refused', recording('unknown-model')],
    ['recorded: unknown session', 'lost session', recording('unknown-session')],
    [
      'the limit of a session',
      'limit',
      built('rate_limit', "You've hit your session limit · resets 3:45pm"),
    ],
    [
      'the limit of a week',
      'limit',
      built('rate_limit', "You've hit your weekly limit · resets Mon 12:00am"),
    ],
    [
      'the limit of a model',
      'limit',
      built('rate_limit', "You've hit your Opus limit · resets 3:45pm"),
    ],
    [
      'a throttle',
      'limit',
      built(
        'rate_limit',
        'API Error: Server is temporarily limiting requests (not your usage limit)',
      ),
    ],
    [
      'a spend limit, while the plan starts anew at a time',
      'limit',
      built('rate_limit', "You've hit your monthly spend limit · your session limit resets 3:45pm"),
    ],
    ['the cap of a gateway', 'limit', built('rate_limit', 'spend limit reached · resets Dec 1')],
    [
      'a personal spend limit',
      'no money',
      built(
        'rate_limit',
        "You've hit your monthly spend limit · raise it at https://claude.ai/settings/usage",
      ),
    ],
    [
      'the spend limit of an organization',
      'no money',
      built(
        'rate_limit',
        "You've hit your org's monthly spend limit · visit https://claude.ai to raise it",
      ),
    ],
    [
      'a shared budget',
      'no money',
      built('rate_limit', "You've hit your team's shared budget · ask your admin to raise it"),
    ],
    [
      'a used-up plan that needs credits',
      'no money',
      [
        ...claude.limit({ status: 'rejected', errorCode: 'credits_required' }),
        ...built('rate_limit', "You've hit your limit"),
      ],
    ],
    ['an account on hold', 'refused', built('account_on_hold', 'Your account is on hold')],
    [
      'an unknown error of the server',
      'limit',
      claude.fails('unknown', 'Oops', { api_error_status: 503 }),
    ],
    ['a full context', 'lost session', built('invalid_request', 'Prompt is too long')],
    [
      'its own limit of steps',
      'other',
      claude.result({ subtype: 'error_max_turns', is_error: true }),
    ],
    [
      'its own limit of money',
      'other',
      claude.result({ subtype: 'error_max_budget_usd', is_error: true }),
    ],
    [
      'an error inside',
      'other',
      claude.result({ subtype: 'error_during_execution', is_error: true }),
    ],
    ['a model that does not want to', 'other', claude.result({ stop_reason: 'refusal' })],
    ['a result without the word if it is an error', 'other', claude.result({ is_error: null })],
  ])('%s: %s', (_, failure, plays) => {
    const result = read(plays);
    expect(result).toMatchObject({ ok: false, failure });
    expect(result.ok ? '' : result.reason).toMatch(/^\S.*\S$/);
  });

  it('also without a result, by the last words of an older version', () => {
    const errors = 'No conversation found with session ID: 00000000-0000-4000-8000-000000000001\n';
    expect(read([], { errors })).toMatchObject({ failure: 'lost session' });
    expect(read([], { errors: "error: unknown option '--x'\n" })).toMatchObject({
      failure: 'other',
      reason: "It ended without a result: error: unknown option '--x'",
    });
  });

  it('and says what a person can do about it', () => {
    const next = (name: string, pays?: 'key') => {
      const result = read(recording(name), pays ? { pays } : {});
      return result.ok ? undefined : result.next;
    };
    expect(next('not-signed-in')).toBe('Sign in with: claude auth login');
    expect(next('wrong-key', 'key')).toBe('Set a key that works in ANTHROPIC_API_KEY.');
    expect(next('unknown-model')).toBe('Choose a model that your account can use.');
    expect(next('no-credit')).toContain('https://platform.claude.com/settings/billing');
    expect(next('overloaded')).toBeUndefined();
  });

  it('and a category from before does not count for a later end', () => {
    const plays = [
      ...claude.fails('rate_limit', 'Wait.').slice(0, 1),
      ...claude.says('It works again.'),
    ];
    expect(
      read([...plays, ...claude.result({ subtype: 'error_during_execution', is_error: true })]),
    ).toMatchObject({
      failure: 'other',
    });
  });

  it('while the answer stays when work in the background ends later', () => {
    const data = { word: 'hello' };
    const later = claude.result({ result: '', num_turns: 0, total_cost_usd: 0.5 });
    const plays = [...claude.result({ result: 'The answer.', structured_output: data }), ...later];
    expect(read(plays, { schema: {} })).toMatchObject({
      ok: true,
      text: 'The answer.',
      data,
      cost: 0.5,
    });
  });
});

const checked = async (
  stand: ReturnType<typeof claudeStandIn>,
  settings: ClaudeCodeSettings = {},
) => claudeCode({ env: stand.env, ...settings }).check(newFolder());

describe('The builder is checked before use', () => {
  it('Everything works', async () => {
    const stand = claudeStandIn({ calls: readyCalls() });
    expect(await checked(stand)).toEqual({
      ...{ name: 'Claude Code', version: '2.1.358', cost: 0.015, cannot: [] },
      pays: 'Your own sign-in in Claude Code pays.',
    });
    // One session in two calls, with the smallest model, a limit, and none of the servers of the person.
    const calls = stand.received();
    expect(calls).toHaveLength(2);
    expect(calls[0]?.args).toContain(calls[1]?.sessionId);
    for (const { args } of calls)
      expect(args.join(' ')).toMatch(/--max-budget-usd 1 --strict-mcp-config --model haiku/);
  });

  it('Not signed in', async () => {
    const stand = claudeStandIn({ calls: [recording('not-signed-in', 1)] });
    await expect(checked(stand)).rejects.toMatchObject({
      message: 'Nobody is signed in to Claude Code on this computer.',
      next: 'Sign in with: claude auth login. Then try again.',
    });
  });

  describe('A needed ability is missing', () => {
    it.each([
      ['--resume', 'continue a session'],
      ['--json-schema', 'give a structured answer'],
      ['--permission-prompts', 'refuse what is not allowed without asking'],
    ])('without %s', async (option, ability) => {
      const help = HELP.filter((line) => !line.includes(option));
      const old = claudeStandIn({ version: '2.0.10 (Claude Code)', help });
      await expect(checked(old)).rejects.toMatchObject({
        message: `Claude Code 2.0.10 is too old. It cannot ${ability}. Version 2.1.277 or newer is needed.`,
        next: 'Update it with: claude update',
      });
      expect(old.received()).toEqual([]);
      const later = claudeStandIn({ version: '3.0.0 (Claude Code)', help });
      await expect(checked(later)).rejects.toMatchObject({
        message: `Claude Code 3.0.0 cannot ${ability}. Version 2.1.358 can.`,
      });
    });

    it('in a version that has all options', async () => {
      const stand = claudeStandIn({ version: '2.1.276 (Claude Code)' });
      await expect(checked(stand)).rejects.toThrow(
        'cannot report the cost of a continued session with everything before it',
      );
      const oldest = claudeStandIn({ version: '2.1.277 (Claude Code)', calls: readyCalls() });
      expect(await checked(oldest)).toMatchObject({ version: '2.1.277' });
    });

    it.each([
      ['2.1.300', 'see if a newer version can do it: claude update'],
      ['2.1.358', 'see if a newer version can do it: claude update'],
      ['2.1.400', 'use version 2.1.358, which this program was tested with'],
    ])('and the advice fits to version %s', async (version, advice) => {
      const [first = []] = readyCalls();
      const calls = [first, claude.result({ structured_output: { word: 'another' } })];
      const stand = claudeStandIn({ version: `${version} (Claude Code)`, calls });
      await expect(checked(stand)).rejects.toMatchObject({
        next: `Try again. If it stays, ${advice}${advice.endsWith('with') ? '.' : ''}`,
      });
    });

    it('although it says that it has all of them', async () => {
      const [first = []] = readyCalls();
      const other = claude.result({ structured_output: { word: 'another' } });
      for (const [call, ability] of [
        [recording('unknown-session', 1), 'continue a session'],
        [claude.result(), 'give a structured answer'],
        [other, 'continue a session'],
      ] as const)
        await expect(checked(claudeStandIn({ calls: [first, call] }))).rejects.toThrow(
          `could not ${ability} in a tiny session`,
        );
      const manual = readyCalls({ permissionMode: 'default' });
      await expect(checked(claudeStandIn({ calls: manual }))).rejects.toThrow(
        '"auto mode" is not available',
      );
    });
  });

  it('is not there, or cannot be started', async () => {
    const env = { PATH: newFolder('empty') };
    await expect(claudeCode({ env }).check(newFolder())).rejects.toThrow(
      'was not found on this computer',
    );
    const broken = claudeStandIn({ version: 'What?' });
    await expect(checked(broken)).rejects.toThrow('did not tell its version');
  });

  it.each([
    ['no-credit', 'has nothing left to pay with: Credit balance is too low'],
    ['overloaded', 'its service does not answer now: API Error: 529 Overloaded.'],
    ['unknown-model', 'does not let you in'],
  ])('ends with a sentence and a next step: %s', async (name, message) => {
    const error: unknown = await checked(claudeStandIn({ calls: [recording(name, 1)] })).catch(
      (thrown: unknown) => thrown,
    );
    expect(error).toMatchObject({
      name: 'Problem',
      next: expect.stringMatching(/[^.]\.( Then try again\.)?$/) as string,
    });
    expect((error as Error).message).toContain(message);
  });
});

describe("The person's own sign-in is used", () => {
  const KEY = 'made-up-key';

  it('An API key is set on the computer', async () => {
    const env = { ANTHROPIC_API_KEY: KEY };
    const own = claudeStandIn({ calls: readyCalls(), env });
    expect((await checked(own)).pays).toBe(
      'Your own sign-in in Claude Code pays. The API key in ANTHROPIC_API_KEY is not used.',
    );
    for (const call of own.received()) expect(call.env.ANTHROPIC_API_KEY).toBeUndefined();

    const key = claudeStandIn({ calls: readyCalls({ apiKeySource: 'ANTHROPIC_API_KEY' }), env });
    expect((await checked(key, { pays: 'key' })).pays).toBe(
      'The API key in ANTHROPIC_API_KEY pays, and not your sign-in in Claude Code.',
    );
    for (const call of key.received()) expect(call.env.ANTHROPIC_API_KEY).toBe(KEY);
  });

  it('names the one that Claude Code takes first when several are set', async () => {
    const both = { ANTHROPIC_API_KEY: KEY, ANTHROPIC_AUTH_TOKEN: 'made-up-token' };
    const paid = async (env: NodeJS.ProcessEnv, pays: 'key' | 'sign-in') =>
      (await checked(claudeStandIn({ calls: readyCalls(), env }), { pays })).pays;
    expect(await paid(both, 'key')).toContain('The API key in ANTHROPIC_AUTH_TOKEN pays');
    const cloud = { ...both, CLAUDE_CODE_USE_VERTEX: '1', CLAUDE_CODE_USE_BEDROCK: '0' };
    expect(await paid(cloud, 'sign-in')).toBe(
      'The cloud account pays that Claude Code uses because of CLAUDE_CODE_USE_VERTEX.',
    );
    await expect(paid(cloud, 'key')).rejects.toThrow('that cloud account pays');
  });

  it.each([
    ...['CLAUDE_CODE_USE_ANTHROPIC_AWS', 'CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD'],
    ...['CLAUDE_CODE_USE_MANTLE', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_FOUNDRY'],
  ])('names the cloud account that pays: %s', async (name) => {
    const env = { [name]: '1', ANTHROPIC_API_KEY: KEY };
    expect((await checked(claudeStandIn({ calls: readyCalls(), env }))).pays).toBe(
      `The cloud account pays that Claude Code uses because of ${name}.`,
    );
    const key = claudeStandIn({ calls: readyCalls(), env });
    await expect(checked(key, { pays: 'key' })).rejects.toThrow('that cloud account pays');
    expect(key.received()).toEqual([]);
  });

  it('names another way to sign in that comes before the login', async () => {
    const env = { ANTHROPIC_PROFILE: 'made-up', ANTHROPIC_API_KEY: KEY };
    expect((await checked(claudeStandIn({ calls: readyCalls(), env }))).pays).toBe(
      'The account pays that ANTHROPIC_PROFILE names in this terminal. The API key in ANTHROPIC_API_KEY is not used.',
    );
  });

  it('is only certain when Claude Code shows it, because its settings can name another account', async () => {
    // Another version could also say nothing at all about the source of a key.
    for (const init of [{}, { apiKeySource: undefined }]) {
      const calls = readyCalls(init, { credential_expires_at: undefined });
      expect((await checked(claudeStandIn({ calls }))).pays).toBe(
        'Your own sign-in in Claude Code pays. If the settings of Claude Code name a token or a cloud account, that one pays instead.',
      );
    }
    // The key is in the terminal, and something in the settings comes before it.
    const env = { ANTHROPIC_API_KEY: KEY };
    const other = claudeStandIn({ calls: readyCalls({ apiKeySource: 'none' }), env });
    await expect(checked(other, { pays: 'key' })).rejects.toThrow(
      'but Claude Code does not use it',
    );
  });

  it('says so when the key that should pay is missing, before anything starts', async () => {
    const stand = claudeStandIn({ calls: readyCalls() });
    await expect(checked(stand, { pays: 'key' })).rejects.toThrow('none is set in this terminal');
    expect(stand.received()).toEqual([]);
  });

  it('notices a key that comes from the settings of Claude Code', async () => {
    const stand = claudeStandIn({ calls: readyCalls({ apiKeySource: 'apiKeyHelper' }) });
    await expect(checked(stand)).rejects.toThrow('name an API key, and that one pays');
    // A sign-in with an account for the API is a sign-in too.
    const console = claudeStandIn({ calls: readyCalls({ apiKeySource: '/login managed key' }) });
    expect((await checked(console)).name).toBe('Claude Code');
  });

  it('knows every key in the terminal, so that none is ever written down', () => {
    const names = [
      ...['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN'],
      ...['AWS_BEARER_TOKEN_BEDROCK', 'ANTHROPIC_FOUNDRY_API_KEY', 'ANTHROPIC_AWS_API_KEY'],
      ...['AWS_SECRET_ACCESS_KEY', 'ANTHROPIC_FOUNDRY_AUTH_TOKEN', 'MCP_CLIENT_SECRET'],
    ];
    const env = Object.fromEntries(names.map((name) => [name, `made-up-${name}`]));
    // This one only sounds like a key. Its value is an ordinary number.
    const other = { CLAUDE_CODE_MAX_OUTPUT_TOKENS: '32000' };
    expect(claudeCode({ env: { ...env, ...other } }).secrets).toEqual(env);
  });

  it('leaves the sign-in where it is, and passes it on to nobody else', async () => {
    const config = newFolder('config');
    mkdirSync(join(config, 'projects'));
    writeFileSync(join(config, '.credentials.json'), 'made-up-sign-in');
    const stand = claudeStandIn({
      calls: readyCalls(),
      env: { CLAUDE_CONFIG_DIR: config, CLAUDE_CODE_OAUTH_TOKEN: 'made-up-token' },
    });
    expect(JSON.stringify(await checked(stand))).not.toMatch(/made-up/);
    expect(stand.received()[0]?.env).toMatchObject({
      ...{ CLAUDE_CONFIG_DIR: config, CLAUDE_CODE_OAUTH_TOKEN: 'made-up-token' },
    });
    expect(JSON.stringify(stand.received().map(({ args, prompt }) => [args, prompt]))).not.toMatch(
      /made-up/,
    );
  });
});
