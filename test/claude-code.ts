// A stand-in for Claude Code. It plays output that the real one gave, see test/recordings/claude-code.
// The recordings of errors come from the real Claude Code 2.1.358 too, talking to a small server on the
// same computer that answered as the documents of the API say. Names, paths, numbers and times in all
// of them are made up. The end of the login has only a made-up day, and the real one is a full time.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Part } from '../src/agent-sessions/parts.js';
import { newFolder, programFolder, root } from './helpers.js';
import { receivedIn, type ReceivedCall } from './scripted-agent/index.js';
import type { Play } from './scripted-agent/play.js';

/** Stands for the session that the call is about. */
const SESSION = '{{session}}';
/** Stands for the word that the check asked the session to remember. */
export const WORD = '{{word}}';

export const recordedLines = (name: string) =>
  readFileSync(join(root, 'test/recordings/claude-code', `${name}.jsonl`), 'utf8')
    .split('\n')
    .filter(Boolean);

const print = (...lines: object[]): Play[] =>
  lines.map((line) => ({ print: `${JSON.stringify({ ...line, session_id: SESSION })}\n` }));

/** One recorded message, with some parts of it changed. */
function message(name: string, type: string, change: Part): object {
  const line = recordedLines(name).findLast((text) => text.includes(`"type":"${type}"`));
  return { ...(JSON.parse(line ?? '{}') as Part), ...change };
}

/** A recording as it is, only with the session of the call. */
export const recording = (name: string, code = 0): Play[] => [
  ...print(...recordedLines(name).map((line) => JSON.parse(line) as object)),
  { exit: code },
];

const content = (part: object) => ({ message: { role: 'assistant', content: [part] } });

/** Single messages in the form of the recordings. */
export const claude = {
  init: (change: Part = {}) => print(message('first', 'system', { subtype: 'init', ...change })),
  says: (text: string) => print(message('first', 'assistant', content({ type: 'text', text }))),
  uses: (name: string, input: object) =>
    print(message('first', 'assistant', content({ type: 'tool_use', name, input }))),
  retries: (error: string) =>
    print(
      message('overloaded', 'system', {
        subtype: 'api_retry',
        attempt: 1,
        error,
        retry_delay_ms: 500,
      }),
    ),
  limit: (change: Part) =>
    print({ type: 'rate_limit_event', rate_limit_info: { rateLimitType: 'five_hour', ...change } }),
  result: (change: Part = {}) => [...print(message('first', 'result', change)), { exit: 0 }],
  /** The two messages of an error of the service. `error` is the category that Claude Code gives it. */
  fails: (error: string, text: string, change: Part = {}) => [
    ...print(
      { ...message('too-many-requests', 'assistant', content({ type: 'text', text })), error },
      message('too-many-requests', 'result', { api_error_status: null, result: text, ...change }),
    ),
    { exit: 1 },
  ],
} satisfies Record<string, (...args: never[]) => Play[]>;

/** What the real one does in the two calls of the check before use. */
export const readyCalls = (init: Part = {}, result: Part = {}): Play[][] => {
  // Only the login of a person has a date on which it ends.
  const all = { credential_expires_at: '2026-02-01', ...result };
  return [
    [...claude.init(init), ...claude.result({ result: 'ok', total_cost_usd: 0.01, ...all })],
    [
      ...claude.init(init),
      ...claude.result({ structured_output: { word: WORD }, total_cost_usd: 0.015, ...all }),
    ],
  ];
};

/** The options that the real one lists, each on a line of its own. */
export const HELP = [
  ...['--print', '--output-format <format>', '--permission-prompts <target>'],
  ...['-r, --resume [value]', '--json-schema <schema>', '--session-id <uuid>'],
].map((option) => `  ${option}`);

export interface ReceivedByClaude extends ReceivedCall {
  args: string[];
  env: Record<string, string>;
}

/** The variables of the test, without the way to other programs. */
export const withoutPath = () =>
  Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH'));

/** Puts a program called "claude" into a folder for PATH. */
export function claudeStandIn({
  version = '2.1.358 (Claude Code)',
  help = HELP,
  calls = [] as Play[][],
  /** What it does when it has to find the checks of a project. These calls have numbers of their own. */
  checks = [] as Play[][],
  env = {} as NodeJS.ProcessEnv,
}) {
  const folder = newFolder('script of claude');
  const forChecks = join(folder, 'checks');
  mkdirSync(forChecks);
  writeFileSync(join(folder, 'script.json'), JSON.stringify(calls));
  writeFileSync(join(forChecks, 'script.json'), JSON.stringify(checks));
  const play = pathToFileURL(join(root, 'test/scripted-agent/play.ts')).href;
  const programs = programFolder(
    'claude',
    `import { readFileSync } from 'node:fs';
import { noteCall, play, readInput } from ${JSON.stringify(play)};
const args = process.argv.slice(2);
const isForChecks = args.some((arg) => arg.includes('"checks":'));
const folder = isForChecks ? ${JSON.stringify(forChecks)} : ${JSON.stringify(folder)};
if (args[0] === '--version') console.log(${JSON.stringify(version)});
else if (args[0] === '--help') console.log(${JSON.stringify(help.join('\n'))});
else {
  const after = (option) => args[args.indexOf(option) + 1];
  const continued = args.includes('--resume');
  const session = after(continued ? '--resume' : '--session-id');
  const number = noteCall(folder, {
    args, env: process.env, folder: process.cwd(), prompt: await readInput(),
    ...(continued ? { sessionId: session } : {}),
    ...(args.includes('--json-schema') ? { schema: JSON.parse(after('--json-schema')) } : {}),
    ...(args.includes('--max-budget-usd') ? { budget: Number(after('--max-budget-usd')) } : {}),
    ...(args.includes('--disallowedTools') ? { readOnly: true } : {}),
  });
  const word = /harbor-\\d+/.exec(readFileSync(folder + '/call-0.json', 'utf8'))?.[0] ?? 'none';
  const script = readFileSync(folder + '/script.json', 'utf8')
    .replaceAll('${SESSION}', session).replaceAll('${WORD}', word);
  await play(JSON.parse(script)[number], folder);
}
`,
  );
  return {
    folder,
    programs,
    // Nothing else can be found, so a test never starts the real one.
    env: { ...withoutPath(), ...env, PATH: programs } as NodeJS.ProcessEnv,
    received: () => receivedIn(folder) as ReceivedByClaude[],
    /** The calls that had to find the checks. */
    receivedForChecks: () => receivedIn(forChecks) as ReceivedByClaude[],
  };
}
