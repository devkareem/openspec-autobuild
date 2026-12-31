import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { follow } from '../../test/agent-contract.js';
import {
  CODEX_HELP,
  codexComplaint,
  codexLines,
  codexPlays,
  codexReadyCalls,
  codexRecording,
  codexStandIn,
} from '../../test/codex.js';
import { newFolder } from '../../test/helpers.js';
import { scriptedAdapter, writeScript } from '../../test/scripted-agent/index.js';
import type { Play } from '../../test/scripted-agent/play.js';
import { startSession } from './adapter.js';
import { codex, strict, type CodexSettings } from './codex.js';
import { CodexOutput } from './codex-output.js';
import type { Failure, Task } from './contract.js';

const task = (more: Partial<Task> = {}): Task => ({
  ...{ prompt: 'Say hello.', folder: newFolder() },
  ...more,
});

const well = () => [...codexPlays.begins(), ...codexPlays.ends('Hello.')];

async function callOf(more: Partial<Task>, settings: CodexSettings = {}, session?: string) {
  const stand = codexStandIn({ calls: [well()] });
  const agent = codex({ env: stand.env, ...settings });
  const open = session === undefined ? agent.start : agent.continue.bind(agent, session);
  const start = task(more);
  await follow((l) => open(start, l));
  const [call] = stand.received();
  if (!call) throw new Error('It was not started.');
  return { ...call, line: call.args.join(' '), folder: start.folder };
}

describe('Codex is started', () => {
  const always = (sandbox: string, folder: string) =>
    `exec --json --sandbox ${sandbox} --approvals-reviewer auto-review --config approval_policy=on-request --skip-git-repo-check --cd ${folder}`;

  it('so that it works without a person and shows each step', async () => {
    const { line, folder } = await callOf({ name: 'Build it', budget: 2 });
    // The prompt is not among them, because Windows allows only short command lines.
    expect(line).toBe(`${always('workspace-write', folder)} -`);
  });

  it('with the session to continue, and with the model and options of the plan', async () => {
    const id = '00000000-0000-4000-8000-000000000001';
    const settings = { model: 'made-up', options: ['--ignore-rules'] };
    const { line, folder } = await callOf({ readOnly: true }, settings, id);
    // Its folder and its sandbox count for a continued session only when they come before "resume".
    expect(line).toBe(
      `${always('read-only', folder)} --model made-up --ignore-rules resume ${id} -`,
    );
  });

  it('without the variables of an outer session, and with those of the person', async () => {
    const outer = {
      ...{ AI_AGENT: 'codex', CODEX_CI: '1', CODEX_THREAD_ID: 'outer', CODEX_SESSION_ID: 'outer' },
      ...{ CODEX_SANDBOX: 'x', CODEX_SANDBOX_NETWORK_DISABLED: '1', CODEX_VERSION: '0.1.0' },
      ...{ CODEX_TOOL_CALL_ID: 'x', CODEX_MANAGED_BY_NPM: '1', CODEX_MANAGED_PACKAGE_ROOT: 'x' },
      // Another agent can have started this program too.
      ...{ CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'outer', CLAUDE_CODE_MESSAGING_TOKEN: 'x' },
    };
    const own = { CODEX_HOME: newFolder('home'), CODEX_CA_CERTIFICATE: 'x', MY_OWN: 'y' };
    const stand = codexStandIn({ calls: [well()], env: { ...outer, ...own } });
    await follow((l) => codex({ env: stand.env }).start(task(), l));
    const env = stand.received()[0]?.env ?? {};
    expect(env).toMatchObject(own);
    expect(Object.keys(env).filter((name) => name in outer)).toEqual([]);
  });

  it('with a schema in a file that is gone afterward', async () => {
    const schema = {
      type: 'object',
      properties: { word: { type: 'string' }, list: { type: 'array', items: {} } },
    };
    const call = await callOf({ schema });
    expect(call.schema).toEqual({
      ...schema,
      ...{ additionalProperties: false, required: ['word', 'list'] },
    });
    expect(call.schemaFile).toMatch(/schema\.json$/);
    expect(existsSync(call.schemaFile ?? '')).toBe(false);
  });
});

it('A schema gets the only form that the service takes, on each level', () => {
  const inner = { type: ['object', 'null'], properties: { type: { type: 'string' } } };
  const open = {
    type: 'object',
    additionalProperties: true,
    required: ['list'],
    properties: {
      list: { type: 'array', items: inner },
      either: { anyOf: [inner, { type: 'number', enum: [1, 2] }] },
      none: { type: 'object' },
    },
  };
  const closed = { ...inner, additionalProperties: false, required: ['type'] };
  expect(strict(open)).toEqual({
    type: 'object',
    additionalProperties: false,
    required: ['list', 'either', 'none'],
    properties: {
      list: { type: 'array', items: closed },
      either: { anyOf: [closed, { type: 'number', enum: [1, 2] }] },
      none: { type: 'object' },
    },
  });
});

const NOON = new Date(2026, 0, 5, 12, 0).getTime();

/** Reads events without a program, because only their meaning is tested here. */
function read(plays: Play[], more: { errors?: string; schema?: object; pays?: 'key' } = {}) {
  const output = new CodexOutput(
    more.schema ? { schema: more.schema } : {},
    more.pays ?? 'sign-in',
    () => NOON,
  );
  let errors = more.errors ?? '';
  const events = plays.flatMap((play) => {
    if ('complain' in play) errors += play.complain;
    return 'print' in play ? output.read(play.print) : [];
  });
  return { events, id: output.id, output, result: output.result({ code: 1, errors }) };
}

const shown = (name: string) =>
  read(codexRecording(name)).events.filter(({ kind }) => kind !== 'working');

describe('A recorded session', () => {
  it('that edited a file, and then ran a command, is read as it was', () => {
    expect(shown('edit')).toEqual([
      { kind: 'text', text: 'I’ll use the file editor and check for a trailing newline.' },
      { kind: 'tool', name: 'Edit', about: 'C:\\work\\trial\\hello.txt' },
      { kind: 'text', text: 'I created `hello.txt` containing only the word `hello`.' },
    ]);
    expect(shown('command')).toEqual([
      { kind: 'text', text: 'I’ll run it in PowerShell and check the output.' },
      { kind: 'tool', name: 'Shell', about: "'echo one two three'" },
      { kind: 'text', text: '```text\none\ntwo\nthree\n```' },
    ]);
    for (const name of ['edit', 'command'])
      expect(read(codexRecording(name)).result).toMatchObject({ ok: true, cost: undefined });
  });

  it('that was continued keeps its name, and gives its answer in the form of the schema', () => {
    const [first, second] = ['remember', 'remembered'].map((name) => codexLines(name)[0]);
    expect(first).toContain('00000000-0000-4000-8000-000000000001');
    expect(second).toBe(first);
    expect(read(codexRecording('remembered'), { schema: {} }).result).toMatchObject({
      ok: true,
      data: { word: 'harbor-512' },
    });
  });

  it('shows other tools too, and each of them once', () => {
    const items = [
      { id: 'a', type: 'mcp_tool_call', server: 'docs', tool: 'search', status: 'in_progress' },
      { id: 'a', type: 'mcp_tool_call', server: 'docs', tool: 'search', status: 'completed' },
      { id: 'b', type: 'web_search', query: 'the weather' },
      { id: 'c', type: 'collab_tool_call', tool: 'spawn_agent', prompt: 'Look at it.' },
      { id: 'd', type: 'command_execution', command: '/bin/bash -lc ls' },
      { id: 'e', type: 'todo_list', items: [] },
      { id: 'f', type: 'from a later version' },
    ];
    const plays = items.map((item) => ({
      print: JSON.stringify({ type: 'item.completed', item }),
    }));
    expect(read(plays).events).toEqual([
      { kind: 'tool', name: 'docs.search', about: '' },
      { kind: 'working' },
      { kind: 'tool', name: 'Web search', about: 'the weather' },
      { kind: 'tool', name: 'spawn_agent', about: 'Look at it.' },
      { kind: 'tool', name: 'Shell', about: 'ls' },
      ...[{ kind: 'working' }, { kind: 'working' }],
    ]);
  });
});

it('A file that cannot be removed after a call is no reason to lose the answer', async () => {
  const folder = newFolder('script');
  writeScript(folder, [[{ end: { text: 'Done.' } }]]);
  const { open } = scriptedAdapter(folder);
  const tidyUp = () => {
    throw new Error('EBUSY');
  };
  const session = startSession(
    { open: (all, id) => ({ ...open(all, id), tidyUp }) },
    task(),
    undefined,
  );
  expect(await session.result).toMatchObject({ ok: true, text: 'Done.' });
});

describe('Every way to end early has its kind', () => {
  it.each<[string, Failure]>([
    ...(
      ['usage-limit', 'usage-limit-days', 'usage-limit-no-time', 'too-many-requests'] as const
    ).map((name): [string, Failure] => [name, 'limit']),
    ...(['overloaded', 'server-error', 'bad-gateway', 'cut-off'] as const).map(
      (name): [string, Failure] => [name, 'limit'],
    ),
    ...(['out-of-credits', 'spend-cap', 'spend-limit', 'quota'] as const).map(
      (name): [string, Failure] => [name, 'no money'],
    ),
    ...(['wrong-key', 'forbidden', 'not-included', 'unknown-model'] as const).map(
      (name): [string, Failure] => [name, 'refused'],
    ),
    ...(['invalid-schema'] as const).map((name): [string, Failure] => [name, 'other']),
    ['too-long', 'lost session'],
  ])('recorded: %s is %s', (name, failure) => {
    const { result } = read(codexRecording(name, 1));
    expect(result).toMatchObject({ ok: false, failure, cost: undefined });
    // In words, and never as JSON.
    expect(result.ok ? '' : result.reason).toMatch(/^[^{\s].*\S$/);
  });

  // These are in the code of Codex, and could not be recorded.
  it.each<[string, Failure]>([
    ['You’ve hit your usage limit for made-up. Switch to another model now, or later.', 'limit'],
    ['Error while reading the server response: made up', 'limit'],
    ['Flex capacity unavailable.', 'limit'],
    ['Policy-restricted capacity is unavailable. Please try again later.', 'limit'],
    ["You've reached your spend limit. Contact your administrator for more access.", 'no money'],
    [
      'Your access token could not be refreshed because your refresh token has expired. Please log out and sign in again.',
      'refused',
    ],
    ['{"detail":"The \'x\' model is not supported when using Codex with a login."}', 'refused'],
    ['turn failed', 'other'],
  ])('in its code: %s', (message, failure) => {
    expect(read(codexPlays.fails(message)).result).toMatchObject({ failure });
  });

  it.each<[string, Failure, string]>([
    ['unknown-session', 'lost session', 'no rollout found for thread'],
    ['not-signed-in', 'refused', 'Not logged in'],
  ])('also before a session has begun: %s', (name, failure, words) => {
    const { result } = read(codexComplaint(name));
    expect(result).toMatchObject({ ok: false, failure });
    expect(result.ok ? '' : result.reason).toContain(words);
  });

  it('and says when a limit ends, in the time of this computer', () => {
    const until = (name: string) => {
      const { result } = read(codexRecording(name));
      return result.ok ? undefined : result.until;
    };
    // Today it names only the time.
    expect(until('usage-limit')).toBe(new Date(2026, 0, 5, 15, 0).getTime());
    expect(until('usage-limit-days')).toBe(new Date(2026, 0, 5, 15, 0).getTime());
    expect(until('usage-limit-no-time')).toBeUndefined();
    const says = (time: string) => {
      const { result } = read(
        codexPlays.fails(`You’ve hit your usage limit. Try again at ${time}.`),
      );
      return result.ok ? undefined : result.until;
    };
    expect(says('12:05 AM')).toBe(new Date(2026, 0, 5, 0, 5).getTime());
    expect(says('12:30 PM')).toBe(new Date(2026, 0, 5, 12, 30).getTime());
    expect(says('Dec 31st, 2026 11:59 PM')).toBe(new Date(2026, 11, 31, 23, 59).getTime());
  });

  it('and says what a person can do about it', () => {
    const next = (name: string, pays?: 'key') => {
      const { result } = read(codexRecording(name), pays ? { pays } : {});
      return result.ok ? undefined : result.next;
    };
    expect(next('wrong-key')).toBe('Sign in with: codex login');
    expect(next('wrong-key', 'key')).toBe('Set a key that works in CODEX_API_KEY.');
    expect(next('unknown-model')).toBe('Choose a model that your account can use.');
    expect(next('not-included')).toBe('Use a plan that has Codex, or an API key.');
    expect(next('out-of-credits')).toContain('https://chatgpt.com/settings/usage');
    expect(next('usage-limit')).toBeUndefined();
  });

  it('while its own tries are no end, and it waits for a network as long as that takes', () => {
    const waits = (name: string) =>
      read(codexRecording(name)).events.filter(({ kind }) => kind === 'waiting');
    expect(waits('server-error')).toHaveLength(5);
    expect(waits('server-error')[0]).toEqual({
      ...{ kind: 'waiting', ms: 0 },
      reason:
        'its service cannot be reached: We’re currently experiencing high demand, which may cause temporary errors.',
    });
    expect(waits('no-connection').at(-1)).toEqual({
      kind: 'waiting',
      reason: 'its service cannot be reached: Connection failed: error sending request',
    });
    const again = [...codexRecording('server-error').slice(0, 4), ...codexPlays.ends('Hello.')];
    expect(read(again).result).toMatchObject({ ok: true, text: 'Hello.' });
  });

  it('and a warning is no end either, but can explain one', () => {
    const warned = codexRecording('warning');
    expect(read([...warned, ...codexPlays.ends('Hello.')])).toMatchObject({
      result: { ok: true },
      events: [{ kind: 'text', text: 'Hello.' }],
    });
    expect(read(warned, { errors: 'Error: it broke\n' }).result).toMatchObject({
      failure: 'other',
      reason: expect.stringMatching(
        /^It ended without a result: Error: it broke It had warned: Under-development/,
      ) as string,
    });
  });
});

const checked = async (stand: ReturnType<typeof codexStandIn>, settings: CodexSettings = {}) =>
  codex({ env: stand.env, ...settings }).check(newFolder());

describe('The builder is checked before use', () => {
  it('Everything works', async () => {
    const stand = codexStandIn({ calls: codexReadyCalls() });
    const ready = await checked(stand);
    expect(ready).toMatchObject({ name: 'Codex', version: '0.180.0', cost: undefined });
    expect(ready.pays).toBe(
      'Your own sign-in in Codex pays, unless its settings name another provider.',
    );
    // One session in two calls.
    const calls = stand.received();
    expect(calls).toHaveLength(2);
    expect(calls[1]?.sessionId).toBe('00000000-0000-4000-8000-000000000001');
  });

  it('and what Codex cannot do is shown', async () => {
    const { cannot } = await checked(codexStandIn({ calls: codexReadyCalls() }));
    expect(cannot.join('\n')).toMatch(/does not report what a session costs/);
    expect(cannot.join('\n')).toMatch(/says nothing while a command runs/);
    // The run compares only the project, so a person has to know about everything else.
    expect(cannot.join('\n')).toMatch(
      /only read can still change files.* in the project is put back.* elsewhere stays/,
    );
    expect(cannot.some((text) => text.startsWith('On Windows'))).toBe(process.platform === 'win32');
  });

  it('Not signed in', async () => {
    const stand = codexStandIn({ calls: [codexComplaint('not-signed-in')], signedIn: '' });
    await expect(checked(stand)).rejects.toMatchObject({
      message: 'Nobody is signed in to Codex on this computer.',
      next: 'Sign in with: codex login. Then try again.',
    });
  });

  it.each([
    ['--approvals-reviewer', 'decide without a person what is allowed'],
    ['resume', 'continue a session'],
    ['--output-schema', 'give a structured answer'],
    ['--json', 'show each step while it works'],
  ])('A needed ability is missing: %s', async (option, ability) => {
    const help = CODEX_HELP.filter((line) => !line.trim().startsWith(option));
    const old = codexStandIn({ version: 'codex-cli 0.179.0', help });
    await expect(checked(old)).rejects.toMatchObject({
      message: `Codex 0.179.0 is too old. It cannot ${ability}. Version 0.180.0 or newer is needed.`,
      next: 'Update it with: codex update',
    });
    expect(old.received()).toEqual([]);
  });

  it('A needed ability is missing, although it says that it has all of them', async () => {
    const [first = []] = codexReadyCalls();
    const other = [...codexPlays.begins(), ...codexPlays.ends('{"word":"another"}')];
    for (const [call, ability] of [
      [codexComplaint('unknown-session'), 'continue a session'],
      [well(), 'give a structured answer'],
      [other, 'continue a session'],
    ] as const)
      await expect(checked(codexStandIn({ calls: [first, call] }))).rejects.toThrow(
        `Codex 0.180.0 could not ${ability} in a tiny session`,
      );
    // An organization can forbid that anybody else than a person decides.
    const asks = [...codexComplaint('asks-a-person').slice(0, 1), ...first];
    await expect(checked(codexStandIn({ calls: [asks] }))).rejects.toThrow(
      'cannot decide here without a person what is allowed',
    );
  });

  it.each([
    ['out-of-credits', 'has nothing left to pay with: Your workspace is out of credits.'],
    ['usage-limit', 'its service does not answer now: You’ve hit your usage limit.'],
    ['unknown-model', 'does not let you in'],
  ])('ends with a sentence and a next step: %s', async (name, message) => {
    const stand = codexStandIn({ calls: [codexRecording(name, 1)] });
    await expect(checked(stand)).rejects.toMatchObject({
      message: expect.stringContaining(message) as string,
      next: expect.stringMatching(/[^.]\.( Then try again\.)?$/) as string,
    });
  });
});

describe('Advice of the maker is shown', () => {
  const KEY = { CODEX_API_KEY: 'made-up-key' };
  const adviceFor = async (signedIn: string, settings: CodexSettings = {}, env = {}) =>
    (await checked(codexStandIn({ calls: codexReadyCalls(), signedIn, env }), settings)).advice;

  it('Codex with a ChatGPT login', async () => {
    const advice = await adviceFor('Logged in using ChatGPT');
    expect(advice?.text).toMatch(/OpenAI recommends an API key instead.*You decide/);
    expect(advice?.source).toBe('https://learn.chatgpt.com/docs/auth');
    // The key is there and does not pay.
    expect(await adviceFor('Logged in using ChatGPT', {}, KEY)).toEqual(advice);
  });

  it('and with nothing else', async () => {
    expect(await adviceFor('API key configured - made-up-***23456')).toBeUndefined();
    expect(await adviceFor('Logged in using access token')).toBeUndefined();
    expect(await adviceFor('Logged in using ChatGPT', { pays: 'key' }, KEY)).toBeUndefined();
  });
});

describe("The person's own sign-in is used", () => {
  const KEYS = { CODEX_API_KEY: 'made-up-key', OPENAI_API_KEY: 'made-up-other' };

  it('An API key is set on the computer', async () => {
    const own = codexStandIn({ calls: codexReadyCalls(), env: KEYS });
    expect((await checked(own)).pays).toBe(
      'Your own sign-in in Codex pays, unless its settings name another provider. The API key in CODEX_API_KEY is not used. The API key in OPENAI_API_KEY is not used.',
    );
    for (const call of own.received()) expect(call.env.CODEX_API_KEY).toBeUndefined();

    const key = codexStandIn({ calls: codexReadyCalls(), env: KEYS });
    expect((await checked(key, { pays: 'key' })).pays).toBe(
      'The API key in CODEX_API_KEY pays, and not your sign-in in Codex.',
    );
    for (const call of key.received()) expect(call.env.CODEX_API_KEY).toBe('made-up-key');
  });

  it('says so when only another key is set, before anything starts', async () => {
    const stand = codexStandIn({ env: { OPENAI_API_KEY: 'made-up-other' } });
    await expect(checked(stand, { pays: 'key' })).rejects.toMatchObject({
      message:
        'An API key should pay, but Codex takes only the one in CODEX_API_KEY, and that is not set in this terminal.',
    });
    expect(stand.received()).toEqual([]);
  });

  it('names another way to sign in that comes before the login', async () => {
    const env = { CODEX_ACCESS_TOKEN: 'made-up-token' };
    const stand = codexStandIn({ calls: codexReadyCalls(), env });
    expect((await checked(stand)).pays).toBe(
      'The account pays that CODEX_ACCESS_TOKEN names in this terminal.',
    );
  });

  it('knows every key in the terminal, so that none is ever written down', async () => {
    const env = {
      ...{ ...KEYS, CODEX_ACCESS_TOKEN: 'made-up-token', AZURE_OPENAI_API_KEY: 'made-up-azure' },
      ...{ AWS_SECRET_ACCESS_KEY: 'made-up-aws' },
    };
    expect(codex({ env: { ...env, CODEX_HOME: 'x' } }).secrets).toEqual(env);
    const calls = [codexPlays.fails('It broke with made-up-key.')];
    const stand = codexStandIn({ calls, env });
    await expect(checked(stand, { pays: 'key' })).rejects.toThrow('with [secret CODEX_API_KEY].');
  });
});
