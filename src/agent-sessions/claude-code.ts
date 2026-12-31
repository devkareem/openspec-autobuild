// Everything that is special about Claude Code. What we know about it is in docs/FACTS.md.
import { randomUUID } from 'node:crypto';
import { Problem } from '../messages/index.js';
import { createAgent, type Adapter } from './adapter.js';
import { ClaudeOutput } from './claude-output.js';
import { realClock, type Clock } from './clock.js';
import type { Agent, Payer, Ready, Task } from './contract.js';
import { textIn } from './parts.js';
import {
  ableVersionOf,
  programOf,
  proveWithTinySession,
  secretsIn,
  setIn,
  versionOf,
  type Product,
} from './product.js';

const NAME = 'Claude Code';

export const CLAUDE_CODE: Product = {
  name: NAME,
  command: 'claude',
  install: 'https://code.claude.com/docs/en/setup',
  help: ['--help'],
  needed: {
    'work without a person': '--print',
    'show each step while it works': '--output-format',
    'refuse what is not allowed without asking': '--permission-prompts',
    'continue a session': '--resume',
    'give a structured answer': '--json-schema',
  },
  oldest: '2.1.277',
  before: 'report the cost of a continued session with everything before it',
  tested: '2.1.358',
  update: 'claude update',
  tryIt: 'claude --print "Say hello"',
};

/** Keys in the terminal, in the order in which Claude Code takes them. All come before the person's sign-in. */
const KEYS = ['ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_API_KEY'];
/** Everything else that is a key, a token or a password for Claude Code. */
const OTHER_SECRETS = [
  ...[
    'CLAUDE_CODE_OAUTH_TOKEN',
    'CLAUDE_CODE_OAUTH_REFRESH_TOKEN',
    'CLAUDE_CODE_CLIENT_KEY_PASSPHRASE',
  ],
  ...['ANTHROPIC_AWS_API_KEY', 'ANTHROPIC_FOUNDRY_API_KEY', 'ANTHROPIC_FOUNDRY_AUTH_TOKEN'],
  ...['AWS_BEARER_TOKEN_BEDROCK', 'AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN'],
  ...['ANTHROPIC_IDENTITY_TOKEN', 'ANTHROPIC_CUSTOM_HEADERS', 'MCP_CLIENT_SECRET'],
];
/** With one of these, a cloud account pays, whatever else is set. */
const CLOUDS = [
  'BEDROCK',
  'VERTEX',
  'FOUNDRY',
  'MANTLE',
  'ANTHROPIC_AWS',
  'ANTHROPIC_GOOGLE_CLOUD',
].map((cloud) => `CLAUDE_CODE_USE_${cloud}`);
/** Other ways to sign in that come before the login of the person, and behind a key. */
const OTHER_SIGN_INS = ['ANTHROPIC_PROFILE', 'ANTHROPIC_FEDERATION_RULE_ID'];
/** Only the settings of Claude Code itself know this, and nobody else reads them. */
const UNLESS = ` If the settings of ${NAME} name a token or a cloud account, that one pays instead.`;

/** Claude Code gives these to the programs it starts. With them, a session would look like a nested one. */
const OUTER_SESSION =
  /^(CLAUDECODE|AI_AGENT|CLAUDE_(PID|EFFORT|JOB_DIR|AGENT_SDK_VERSION)|CLAUDE_CODE_(CHILD_SESSION|CHILD_NOTES_DIR|SESSION_ID|SESSION_ATTENDED|ENTRYPOINT|EXECPATH|MESSAGING_SOCKET|MESSAGING_TOKEN|BRIDGE_SESSION_ID|REMOTE|REMOTE_SESSION_ID|SSE_PORT|STARTER_READS_FOLDER_SETTINGS))$/i;

export interface ClaudeCodeSettings {
  /** The variables of the terminal. */
  env?: NodeJS.ProcessEnv;
  /** Who pays when a key is set too. */
  pays?: Payer;
  /** Without it, the model that the person has set in Claude Code. */
  model?: string;
  /** Further options for each session, as Claude Code names them. */
  options?: readonly string[];
  clock?: Clock;
}

/** The variables for a session: no outer session, and a key only when it should pay. */
function cleaned(env: NodeJS.ProcessEnv, pays: Payer): NodeJS.ProcessEnv {
  const keys = pays === 'key' ? [] : setIn(env, KEYS);
  return Object.fromEntries(
    Object.entries(env).filter(([name]) => !OUTER_SESSION.test(name) && !keys.includes(name)),
  );
}

/** Says before a start who pays, and stops when the key that should pay is not there. */
function whoPays(env: NodeJS.ProcessEnv, pays: Payer): string {
  const [key] = setIn(env, KEYS);
  const [cloud] = setIn(env, CLOUDS).filter((name) => !/^(0|false|no|off)$/i.test(env[name] ?? ''));
  if (cloud !== undefined) {
    if (pays === 'key')
      throw new Problem(
        `An API key should pay, but ${cloud} is set, and then that cloud account pays.`,
        `Remove ${cloud} from this terminal, or let the cloud account pay as your own sign-in.`,
      );
    return `The cloud account pays that ${NAME} uses because of ${cloud}.`;
  }
  if (pays === 'key') {
    if (key === undefined)
      throw new Problem(
        `An API key should pay, but none is set in this terminal.`,
        `Set ANTHROPIC_API_KEY, or let your own sign-in pay.`,
      );
    return `The API key in ${key} pays, and not your sign-in in ${NAME}.`;
  }
  const unused = key === undefined ? '' : ` The API key in ${key} is not used.`;
  const [other] = env.CLAUDE_CODE_OAUTH_TOKEN ? [] : setIn(env, OTHER_SIGN_INS);
  return other === undefined
    ? `Your own sign-in in ${NAME} pays.${unused}`
    : `The account pays that ${other} names in this terminal.${unused}`;
}

/** Claude Code as the builder, as the person installed it and with the sign-in that they made. */
export function claudeCode({
  env = process.env,
  pays = 'sign-in',
  model,
  options = [],
  clock = realClock,
}: ClaudeCodeSettings = {}): Agent {
  function open(task: Task, sessionId: string | undefined, more: readonly string[] = options) {
    const id = sessionId ?? randomUUID();
    const found = programOf(CLAUDE_CODE, env);
    const args = [
      ...found.args,
      ...['--print', '--output-format', 'stream-json', '--verbose'],
      ...['--permission-mode', 'auto', '--permission-prompts', 'none'],
      ...(sessionId === undefined ? ['--session-id', id] : ['--resume', id]),
      ...(sessionId === undefined && task.name ? ['--name', task.name] : []),
      ...(model === undefined ? [] : ['--model', model]),
      ...(task.schema ? ['--json-schema', JSON.stringify(task.schema)] : []),
      ...(task.budget === undefined ? [] : ['--max-budget-usd', String(task.budget)]),
      ...more,
      // This option takes everything behind it, so it comes last.
      ...(task.readOnly ? ['--disallowedTools', 'Edit', 'Write', 'NotebookEdit'] : []),
    ];
    return {
      command: {
        ...{ file: found.file, args, folder: task.folder, input: task.prompt },
        env: cleaned(env, pays),
      },
      reader: new ClaudeOutput(task, pays, id),
    };
  }

  async function check(folder: string): Promise<Ready> {
    // First of all it has to be here. Who pays does not matter before that.
    const version = await ableVersionOf(CLAUDE_CODE, cleaned(env, pays), folder);
    const sentence = whoPays(env, pays);
    // A small model is enough to prove this, and the person's own servers are not needed.
    const tiny = [
      '--strict-mcp-config',
      ...(model === undefined ? ['--model', 'haiku'] : []),
      ...options,
    ];
    const outputs: ClaudeOutput[] = [];
    let source: string | undefined;
    const cost = await proveWithTinySession(
      CLAUDE_CODE,
      version,
      {
        secrets: adapter.secrets,
        open: (task, id) => {
          const opened = open(task, id, tiny);
          outputs.push(opened.reader);
          return opened;
        },
      },
      {
        ...{ folder, clock },
        afterFirst: () => {
          if (textIn(outputs[0]?.settings, 'permissionMode') !== 'auto')
            throw new Problem(
              `${NAME} ${version} cannot decide here without a person what is allowed. Its "auto mode" is not available.`,
              'See what it needs at https://code.claude.com/docs/en/permission-modes, and try again.',
            );
          source = textIn(outputs[0]?.settings, 'apiKeySource');
          checkSource(source);
        },
      },
    );
    const isCertain =
      !sentence.startsWith('Your own') ||
      (source !== undefined && source !== 'none') ||
      outputs.some(({ signedInWithLogin }) => signedInWithLogin);
    return {
      ...{ name: NAME, version, pays: isCertain ? sentence : sentence + UNLESS, cost },
      cannot: [],
    };
  }

  /** A key can also come from the settings of Claude Code, where this program does not look. */
  function checkSource(source: string | undefined): void {
    const fromSettings = source === 'apiKeyHelper' || source === 'ANTHROPIC_API_KEY';
    const [key] = setIn(env, KEYS);
    if (pays === 'key' && key === 'ANTHROPIC_API_KEY' && source !== key)
      throw new Problem(
        `The API key in ${key} should pay, but ${NAME} does not use it. Its settings name something that comes first.`,
        `Look for a token or a cloud account in the settings of ${NAME}, or let your own sign-in pay.`,
      );
    if (pays === 'sign-in' && fromSettings)
      throw new Problem(
        `Your own sign-in should pay, but the settings of ${NAME} name an API key, and that one pays.`,
        `Remove ${source} from the settings of ${NAME}, or let the key pay.`,
      );
  }

  const adapter: Adapter = {
    name: NAME,
    secrets: secretsIn(env, [...KEYS, ...OTHER_SECRETS]),
    version: (folder) => versionOf(CLAUDE_CODE, cleaned(env, pays), folder),
    check,
    open,
  };
  return createAgent(adapter);
}
