// Everything that is special about Claude Code. What we know about it is in docs/FACTS.md.
import { randomInt, randomUUID } from 'node:crypto';
import { Problem } from '../messages/index.js';
import { behindBatchFile, findOnPath, isOlder, run, whyItFailed } from '../programs/index.js';
import { createAgent, startSession, type Adapter } from './adapter.js';
import { ClaudeOutput } from './claude-output.js';
import { MINUTE, realClock, type Clock } from './clock.js';
import type { Agent, EndedEarly, Payer, Ready, Task } from './contract.js';
import { isPart, textIn } from './parts.js';
import { Secrets } from './secrets.js';
import { sentence } from './text.js';
import { notEnded } from './programs.js';
import { watched } from './watch.js';

const NAME = 'Claude Code';

/** Before this version, a continued session did not report its cost with everything before it. */
export const OLDEST = '2.1.277';
/** The version whose output the tests hold. */
export const TESTED = '2.1.358';

/** What a run needs, and the option that shows that this version has it. */
const NEEDED = {
  'work without a person': '--print',
  'show each step while it works': '--output-format',
  'refuse what is not allowed without asking': '--permission-prompts',
  'continue a session': '--resume',
  'give a structured answer': '--json-schema',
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

/** Those of the names that have a value, in the same order. On Windows, big and small letters are the same. */
const setIn = (env: NodeJS.ProcessEnv, names: readonly string[]) =>
  names.flatMap((name) => {
    const found = Object.keys(env).find((key) => key.toUpperCase() === name);
    return found !== undefined && env[found] ? [found] : [];
  });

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
  /** Looks for it at each start, because it updates itself. */
  function program(): { file: string; args: string[] } {
    const file = findOnPath('claude', env);
    if (file === undefined)
      throw new Problem(
        `${NAME} was not found on this computer.`,
        'Install it as https://code.claude.com/docs/en/setup says, and try again.',
      );
    const direct = behindBatchFile(file);
    if (!direct)
      throw new Problem(
        `${NAME} cannot be started without a person through the batch file ${file}.`,
        'Install it again as https://code.claude.com/docs/en/setup says, and try again.',
      );
    return direct;
  }

  function open(task: Task, sessionId: string | undefined, more: readonly string[] = options) {
    const id = sessionId ?? randomUUID();
    const found = program();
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
    const sentence = whoPays(env, pays);
    const version = await checkAbilities(folder);
    // A small model is enough to prove this, and the person's own servers are not needed.
    const tiny = [
      '--strict-mcp-config',
      ...(model === undefined ? ['--model', 'haiku'] : []),
      ...options,
    ];
    const word = `harbor-${randomInt(100, 1000)}`;
    const outputs: ClaudeOutput[] = [];
    const ask = async (task: Omit<Task, 'folder' | 'budget'>, sessionId?: string) => {
      const openTiny = (all: Task, id: string | undefined) => {
        const opened = open(all, id, tiny);
        outputs.push(opened.reader);
        return opened;
      };
      const { session } = watched(
        (listener) =>
          startSession({ open: openTiny }, { ...task, folder, budget: 1 }, sessionId, listener),
        {},
        // Nobody wants to look at a check for an hour. It normally takes some seconds.
        { clock, silent: 5 * MINUTE, longestWait: 5 * MINUTE },
      );
      const result = await session.result;
      if (result.unsure !== undefined) throw notEnded(result.unsure);
      return { id: session.id, result };
    };

    const first = await ask({
      prompt: `Remember this word: ${word}. Answer only with: ok`,
      name: 'Is it ready?',
    });
    if (!first.result.ok) throw notReady(first.result);
    if (textIn(outputs[0]?.settings, 'permissionMode') !== 'auto')
      throw new Problem(
        `${NAME} ${version} cannot decide here without a person what is allowed. Its "auto mode" is not available.`,
        'See what it needs at https://code.claude.com/docs/en/permission-modes, and try again.',
      );
    const source = textIn(outputs[0]?.settings, 'apiKeySource');
    checkSource(source);
    const second = await ask(
      {
        prompt: 'Which word did I ask you to remember?',
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['word'],
          properties: { word: { type: 'string' } },
        },
      },
      first.id,
    );
    const missing = (ability: string, why: string) =>
      new Problem(
        `${NAME} ${version} could not ${ability} in a tiny session: ${why}`,
        isOlder(TESTED, version)
          ? `Try again. If it stays, use version ${TESTED}, which this program was tested with.`
          : 'Try again. If it stays, see if a newer version can do it: claude update',
      );
    if (!second.result.ok) {
      if (second.result.failure === 'lost session')
        throw missing('continue a session', second.result.reason);
      if (second.result.reason.includes('no structured answer'))
        throw missing('give a structured answer', second.result.reason);
      throw notReady(second.result);
    }
    const answer = isPart(second.result.data) ? textIn(second.result.data, 'word') : undefined;
    if (answer?.includes(word) !== true)
      throw missing('continue a session', 'it did not remember what was said before.');
    const isCertain =
      !sentence.startsWith('Your own') ||
      (source !== undefined && source !== 'none') ||
      outputs.some(({ signedInWithLogin }) => signedInWithLogin);
    return {
      ...{ name: NAME, version, pays: isCertain ? sentence : sentence + UNLESS },
      cost: second.result.cost ?? first.result.cost,
    };
  }

  /** The version, when it has all options that a run needs. This starts no session. */
  async function checkAbilities(folder: string): Promise<string> {
    const { file, args } = program();
    const ask = (option: string) =>
      run(file, [...args, option], { cwd: folder, env: cleaned(env, pays) });
    const answer = await ask('--version');
    const version = /^\s*(\d+\.\d+\.\d+)\b/.exec(answer.out)?.[1];
    if (version === undefined)
      throw new Problem(
        `${NAME} did not tell its version: ${whyItFailed(answer)}`,
        'See if it works with: claude --version',
      );
    const help = (await ask('--help')).out;
    const missing = Object.entries(NEEDED)
      .filter(([, option]) => !new RegExp(`${option}(?![\\w-])`).test(help))
      .map(([ability]) => ability);
    if (missing.length === 0 && isOlder(version, OLDEST))
      missing.push('report the cost of a continued session with everything before it');
    if (missing.length === 0) return version;
    const list = missing.join(', or ');
    throw isOlder(version, OLDEST)
      ? new Problem(
          `${NAME} ${version} is too old. It cannot ${list}. Version ${OLDEST} or newer is needed.`,
          'Update it with: claude update',
        )
      : new Problem(
          `${NAME} ${version} cannot ${list}. Version ${TESTED} can.`,
          'Update openspec-autobuild, or use that version of Claude Code.',
        );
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

  const notReady = ({ failure, reason: words, next, until }: EndedEarly) => {
    const reason = new Secrets(adapter.secrets).clean(words);
    const again = `${sentence(next ?? 'Repair this')} Then try again.`;
    switch (failure) {
      case 'refused':
        return /not logged in/i.test(reason)
          ? new Problem(`Nobody is signed in to ${NAME} on this computer.`, again)
          : new Problem(`The service of ${NAME} does not let you in: ${reason}`, again);
      case 'no money':
        return new Problem(`${NAME} has nothing left to pay with: ${reason}`, again);
      case 'limit':
        return new Problem(
          `${NAME} is installed, but its service does not answer now: ${reason}`,
          until === undefined
            ? 'Try again later.'
            : `Try again after ${new Date(until).toLocaleString('en-US')}.`,
        );
      default:
        return new Problem(
          `The tiny session of ${NAME} did not work: ${reason}`,
          'See if it works with: claude --print "Say hello"',
        );
    }
  };

  const adapter: Adapter = {
    name: NAME,
    // Kept only to replace them, in case a session prints its variables.
    secrets: Object.fromEntries(
      [...KEYS, ...OTHER_SECRETS].flatMap((name) => {
        const value = Object.entries(env).find(([key]) => key.toUpperCase() === name)?.[1];
        return value ? [[name, value]] : [];
      }),
    ),
    check,
    open,
  };
  return createAgent(adapter);
}
