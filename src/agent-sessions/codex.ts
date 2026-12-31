// Everything that is special about Codex. What we know about it is in docs/FACTS.md.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Problem } from '../messages/index.js';
import { run } from '../programs/index.js';
import { createAgent, type Adapter, type Opened } from './adapter.js';
import { realClock, type Clock } from './clock.js';
import { CodexOutput } from './codex-output.js';
import type { Agent, Payer, Ready, Task } from './contract.js';
import { isPart, type Part } from './parts.js';
import {
  ableVersionOf,
  programOf,
  proveWithTinySession,
  setIn,
  versionOf,
  type Product,
} from './product.js';
import { secretsIn } from './secrets.js';
import { minutes } from './text.js';
import { SILENT } from './watch.js';

const NAME = 'Codex';

export const CODEX: Product = {
  name: NAME,
  command: 'codex',
  install: 'https://learn.chatgpt.com/docs/codex/cli',
  help: ['exec', '--help'],
  needed: {
    'show each step while it works': '--json',
    'decide without a person what is allowed': '--approvals-reviewer',
    'continue a session': 'resume',
    'give a structured answer': '--output-schema',
  },
  oldest: '0.180.0',
  tested: '0.180.0',
  update: 'codex update',
  tryIt: 'codex exec --skip-git-repo-check "Say hello"',
};

/** The only key in the terminal that it takes. It comes before the person's sign-in. */
const KEY = 'CODEX_API_KEY';
/** People often have this one, and expect that it is used. */
const OTHER_KEY = 'OPENAI_API_KEY';
/** Other ways to sign in that come before the login of the person. */
const OTHER_SIGN_INS = ['OPENAI_FEDERATION_RULE_ID', 'CODEX_ACCESS_TOKEN'];

/** Codex gives these to the programs that it starts. With them, a session would look like a nested one. */
const OUTER_SESSION =
  /^(AI_AGENT|CODEX_(CI|VERSION|SESSION_ID|THREAD_ID|TOOL_CALL_ID|SANDBOX|SANDBOX_NETWORK_DISABLED|PERMISSION_PROFILE|MANAGED_BY_NPM|MANAGED_PACKAGE_ROOT|APPLY_PATCH_PRESERVE_LINE_ENDINGS))$/i;

const CANNOT = [
  'It does not report what a session costs. So a limit on money has no effect, and only one on time does.',
  `It says nothing while a command runs. So a session whose command takes longer than the limit on silence, which is ${minutes(SILENT)} unless you set another one, is stopped as if it hangs.`,
  'A session that may only read can still change files, when another model of OpenAI allows a command that does. What it changes in the project is put back afterward. What it changes elsewhere stays, and nobody looks for it.',
];
const CANNOT_ON_WINDOWS =
  'On Windows, it uses its sandbox only when its settings name one, see https://learn.chatgpt.com/docs/windows/windows-sandbox. Without that, another model of OpenAI decides about each command, which takes some seconds each time.';

/** Read on 2026-12-31. */
const ADVICE = {
  text: 'You are signed in with a ChatGPT plan. For programs that start Codex, such as this one, OpenAI recommends an API key instead: "Use API key authentication for programmatic Codex CLI workflows". You decide which of them pays.',
  source: 'https://learn.chatgpt.com/docs/auth',
};

export interface CodexSettings {
  /** The variables of the terminal. */
  env?: NodeJS.ProcessEnv;
  /** Who pays when a key is set too. */
  pays?: Payer;
  /** Without it, the model that the person has set in Codex. */
  model?: string;
  /** Further options for each session, as `codex exec` names them. */
  options?: readonly string[];
  clock?: Clock;
}

/** The variables for a session: no outer session, and a key only when it should pay. */
const cleaned = (env: NodeJS.ProcessEnv, pays: Payer): NodeJS.ProcessEnv =>
  Object.fromEntries(
    Object.entries(env).filter(
      ([name]) => !OUTER_SESSION.test(name) && (pays === 'key' || name.toUpperCase() !== KEY),
    ),
  );

/**
 * The service takes only schemas in which each object names all of its parts as needed, and allows no others.
 * An answer of this form also fits the schema as it was.
 */
export function strict(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(strict);
  if (!isPart(schema)) return schema;
  const all: Part = Object.fromEntries(
    Object.entries(schema).map(([key, value]) => [key, strict(value)]),
  );
  if (![all.type].flat().includes('object') || !isPart(all.properties)) return all;
  return { ...all, additionalProperties: false, required: Object.keys(all.properties) };
}

/** Says before a start who pays, and stops when the key that should pay is not there. */
function whoPays(env: NodeJS.ProcessEnv, pays: Payer): string {
  const [key] = setIn(env, [KEY]);
  const [other] = setIn(env, [OTHER_KEY]);
  if (pays === 'key') {
    if (key !== undefined) return `The API key in ${key} pays, and not your sign-in in ${NAME}.`;
    throw new Problem(
      `An API key should pay, but ${NAME} takes only the one in ${KEY}, and that is not set in this terminal.`,
      `Set ${KEY}, or let your own sign-in pay.`,
    );
  }
  const unused = [key, other].filter((name) => name !== undefined);
  const [signIn] = setIn(env, OTHER_SIGN_INS);
  return [
    signIn === undefined
      ? `Your own sign-in in ${NAME} pays, unless its settings name another provider.`
      : `The account pays that ${signIn} names in this terminal.`,
    ...unused.map((name) => `The API key in ${name} is not used.`),
  ].join(' ');
}

/** Codex as the builder, as the person installed it and with the sign-in that they made. */
export function codex({
  env = process.env,
  pays = 'sign-in',
  model,
  options = [],
  clock = realClock,
}: CodexSettings = {}): Agent {
  function open(task: Task, sessionId: string | undefined): Opened & { reader: CodexOutput } {
    const found = programOf(CODEX, env);
    // Codex reads a schema only from a file.
    const place = task.schema && mkdtempSync(join(tmpdir(), 'openspec-autobuild-'));
    const schema = place && join(place, 'schema.json');
    if (schema) writeFileSync(schema, JSON.stringify(strict(task.schema)));
    const args = [
      ...found.args,
      // What it may do is decided by its sandbox, and by its own reviewer for everything beyond that.
      ...['exec', '--json', '--sandbox', task.readOnly ? 'read-only' : 'workspace-write'],
      ...['--approvals-reviewer', 'auto-review', '--config', 'approval_policy=on-request'],
      // The project does not have to be a repository that Codex knows. A continued session would otherwise
      // stay in the folder that it began in. Codex is started in this folder too, so only a full path leads there.
      ...['--skip-git-repo-check', '--cd', resolve(task.folder)],
      ...(model === undefined ? [] : ['--model', model]),
      ...(schema ? ['--output-schema', schema] : []),
      ...options,
      ...(sessionId === undefined ? [] : ['resume', sessionId]),
      // The task comes from the standard input.
      '-',
    ];
    return {
      command: {
        ...{ file: found.file, args, folder: task.folder, input: task.prompt },
        env: cleaned(env, pays),
      },
      reader: new CodexOutput(task, pays, clock.now, sessionId),
      ...(place
        ? {
            tidyUp: () => {
              rmSync(place, { recursive: true, force: true });
            },
          }
        : {}),
    };
  }

  /** Asks Codex how the person signed in. It never shows the sign-in itself, only a part of a key. */
  async function isWithChatGPT(folder: string): Promise<boolean> {
    const { file, args } = programOf(CODEX, env);
    const asked = { cwd: folder, env: cleaned(env, pays) };
    const { out, err } = await run(file, [...args, 'login', 'status'], asked);
    return /logged in using chatgpt/i.test(`${out}\n${err}`);
  }

  async function check(folder: string): Promise<Ready> {
    // First of all it has to be here. Who pays does not matter before that.
    const version = await ableVersionOf(CODEX, cleaned(env, pays), folder);
    const sentence = whoPays(env, pays);
    const outputs: CodexOutput[] = [];
    const cost = await proveWithTinySession(
      CODEX,
      version,
      {
        secrets: adapter.secrets,
        open: (task, id) => {
          const opened = open(task, id);
          outputs.push(opened.reader);
          return opened;
        },
      },
      {
        ...{ folder, clock },
        afterFirst: () => {
          if (outputs[0]?.asksPerson)
            throw new Problem(
              `${NAME} ${version} cannot decide here without a person what is allowed. Its automatic review is not available.`,
              'See what it needs at https://learn.chatgpt.com/docs/sandboxing/auto-review, and try again.',
            );
        },
      },
    );
    return {
      ...{ name: NAME, version, pays: sentence, cost },
      cannot: process.platform === 'win32' ? [...CANNOT, CANNOT_ON_WINDOWS] : CANNOT,
      ...(pays === 'sign-in' && (await isWithChatGPT(folder)) ? { advice: ADVICE } : {}),
    };
  }

  const adapter: Adapter = {
    name: NAME,
    secrets: secretsIn(env),
    version: (folder) => versionOf(CODEX, cleaned(env, pays), folder),
    check,
    open,
  };
  return createAgent(adapter);
}
