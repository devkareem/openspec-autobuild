// A stand-in for Codex. It plays output that the real one gave, see test/recordings/codex.
// Codex 0.180.0 on Windows gave all of them. Those of errors come from a small server on the same computer
// that answered as the service does, with a made-up key. Names, paths, numbers and times are made up.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Part } from '../src/agent-sessions/parts.js';
import { withoutPath } from './claude-code.js';
import { newFolder, programFolder, root } from './helpers.js';
import { receivedIn, type ReceivedCall } from './scripted-agent/index.js';
import type { Play } from './scripted-agent/play.js';

/** Stands for the session that the call is about. */
const SESSION = '{{session}}';
/** Stands for the word that the check asked the session to remember. */
export const WORD = '{{word}}';

const read = (file: string) => readFileSync(join(root, 'test/recordings/codex', file), 'utf8');

export const codexLines = (name: string) => read(`${name}.jsonl`).split('\n').filter(Boolean);

const print = (...events: object[]): Play[] =>
  events.map((event) => ({ print: `${JSON.stringify(event)}\n` }));

/** A recording as it is, only with the session of the call. */
export const codexRecording = (name: string, code = 0): Play[] => [
  ...codexLines(name).flatMap((line) => {
    const event = JSON.parse(line) as Part;
    return print('thread_id' in event ? { ...event, thread_id: SESSION } : event);
  }),
  { exit: code },
];

/** What it says only as an error, and before a session has begun. */
export const codexComplaint = (name: string): Play[] => [
  { complain: read(`${name}.txt`) },
  { exit: 1 },
];

const item = (id: string, type: string, more: object) => ({ id, type, ...more });

/** The service names a time in the time of this computer, such as "Jan 5th, 2026 3:00 PM". */
function asCodexWrites(time: number): string {
  const date = new Date(time);
  const month = date.toLocaleString('en-US', { month: 'short' });
  const day = date.getDate();
  const ending = ['th', 'st', 'nd', 'rd'][day % 10 > 3 || (day > 10 && day < 14) ? 0 : day % 10];
  const clock = date.toLocaleString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  // Newer versions of Node put a special space before AM and PM.
  return `${month} ${day}${ending ?? 'th'}, ${date.getFullYear()} ${clock.replace(/\s/, ' ')}`;
}

const says = (text: string) =>
  print({ type: 'item.completed', item: item('said', 'agent_message', { text }) });
const fails = (message: string): Play[] => [
  ...print({ type: 'error', message }, { type: 'turn.failed', error: { message } }),
  { exit: 1 },
];

/** Single events in the form of the recordings. */
export const codexPlays = {
  begins: () => print({ type: 'thread.started', thread_id: SESSION }, { type: 'turn.started' }),
  says,
  runs: (command: string) => {
    const it = { command, aggregated_output: '', exit_code: null, status: 'in_progress' };
    const ended = { ...it, aggregated_output: 'x\r\n', exit_code: 0, status: 'completed' };
    return print(
      { type: 'item.started', item: item('ran', 'command_execution', it) },
      { type: 'item.completed', item: item('ran', 'command_execution', ended) },
    );
  },
  reconnects: () => print(JSON.parse(codexLines('server-error')[2] ?? '{}') as object),
  /** The last message is the answer. */
  ends: (text: string) => [
    ...says(text),
    ...print(JSON.parse(codexLines('remember').at(-1) ?? '{}') as object),
    { exit: 0 },
  ],
  fails,
  limit: (until: number) =>
    fails(
      codexLines('usage-limit-days')
        .map((line) => (JSON.parse(line) as { message?: string }).message)
        .find((message) => message !== undefined)
        ?.replace(/at Jan.*$/, `at ${asCodexWrites(until)}.`) ?? '',
    ),
} satisfies Record<string, (...args: never[]) => Play[]>;

/** What the real one does in the two calls of the check before use. */
export const codexReadyCalls = (): Play[][] => [
  [...codexPlays.begins(), ...codexPlays.ends('ok')],
  [...codexPlays.begins(), ...codexPlays.ends(JSON.stringify({ word: WORD }))],
];

/** The lines of its help that name what a run needs. */
export const CODEX_HELP = [
  '  resume  Resume a previous session by id or pick the most recent with --last',
  '      --approvals-reviewer <APPROVALS_REVIEWER>',
  '      --output-schema <FILE>',
  '      --json',
];

export interface ReceivedByCodex extends ReceivedCall {
  args: string[];
  env: Record<string, string>;
  /** Where the schema was. */
  schemaFile?: string;
}

/** Puts a program called "codex" into a folder for PATH. */
export function codexStandIn({
  version = 'codex-cli 0.180.0',
  help = CODEX_HELP,
  calls = [] as Play[][],
  /** What `codex login status` says. It says that as an error. */
  signedIn = 'Logged in using ChatGPT',
  env = {} as NodeJS.ProcessEnv,
}) {
  const folder = newFolder('script of codex');
  writeFileSync(join(folder, 'script.json'), JSON.stringify(calls));
  const play = pathToFileURL(join(root, 'test/scripted-agent/play.ts')).href;
  const programs = programFolder(
    'codex',
    `import { readFileSync } from 'node:fs';
import { noteCall, play, readInput } from ${JSON.stringify(play)};
const folder = ${JSON.stringify(folder)};
const args = process.argv.slice(2);
if (args[0] === '--version') console.log(${JSON.stringify(version)});
else if (args[1] === '--help') console.log(${JSON.stringify(help.join('\n'))});
else if (args[0] === 'login') console.error(${JSON.stringify(signedIn)});
else {
  const after = (option) => args.includes(option) ? args[args.indexOf(option) + 1] : undefined;
  const continued = after('resume');
  const schemaFile = after('--output-schema');
  // As the real one does, which looks for this folder from the one that it is started in.
  try { process.chdir(after('--cd') ?? '.'); }
  catch {
    console.error('Error: The system cannot find the file specified. (os error 2)');
    process.exit(1);
  }
  const number = noteCall(folder, {
    args, env: process.env, folder: process.cwd(), prompt: await readInput(),
    ...(continued ? { sessionId: continued } : {}),
    ...(schemaFile ? { schemaFile, schema: JSON.parse(readFileSync(schemaFile, 'utf8')) } : {}),
    ...(after('--sandbox') === 'read-only' ? { readOnly: true } : {}),
  });
  const session = continued ?? '00000000-0000-4000-8000-' + String(number + 1).padStart(12, '0');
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
    received: () => receivedIn(folder) as ReceivedByCodex[],
  };
}
