#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { builderAsText, builders, checkEach, type Payer } from '../agent-sessions/index.js';
import { asProblem, oneLine, Problem } from '../messages/index.js';
import { asText, scan } from '../project-scan/index.js';

const HELP = `Builds, tests and reviews all planned OpenSpec changes, one after another, while you are away.
So far it can list them, and try the coding agent that will do the work.

Usage: openspec-autobuild [command] [options]

Commands:
  scan           List every change that is not finished, its state, and what stops it.
                 This is also what happens without a command. It changes nothing.
  builder        Prove with one tiny session each that Claude Code and Codex are here, signed
                 in, and able to work without you. One of them is enough. This uses a little of
                 your plans or keys.

Options:
  --json         Give the answer as JSON, for agents and scripts
  --pays <who>   For "builder": "sign-in" for your own sign-in in each agent, which is what
                 happens without this option, or "key" for the API keys in this terminal:
                 ANTHROPIC_API_KEY for Claude Code, and CODEX_API_KEY for Codex
  -h, --help     Show this help
  -v, --version  Show the version of this program

Exit codes:
  0              It worked, also when nothing is left to build
  1              It did not work, or no agent is ready. The message says why and what to do next
  2              The command was not understood`;

/** The command was typed in a way that the program does not know. */
class WrongUse extends Problem {
  constructor(message: string) {
    super(message, 'See what is possible with: openspec-autobuild --help');
  }
}

const version = () =>
  (
    JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
      version: string;
    }
  ).version;

function read(args: string[]) {
  try {
    return parseArgs({
      args,
      allowPositionals: true,
      options: {
        json: { type: 'boolean' },
        pays: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (error) {
    // Node adds advice for programmers after the first sentence.
    const [message = ''] = (error as Error).message.split('. ');
    throw new WrongUse(`${message.replace(/\.$/, '')}.`);
  }
}

const isPayer = (text: string): text is Payer => text === 'sign-in' || text === 'key';

async function answer(args: string[]): Promise<string | undefined> {
  const { values, positionals } = read(args);
  if (values.help) return HELP;
  if (values.version) return version();
  const [command = 'scan', ...rest] = positionals;
  if (command !== 'scan' && command !== 'builder')
    throw new WrongUse(`There is no command "${command}".`);
  if (rest.length)
    throw new WrongUse(`"${command}" takes no further words, such as "${rest.join(' ')}".`);
  const { pays } = values;
  if (pays !== undefined && command !== 'builder')
    throw new WrongUse('The option "--pays" belongs to the command "builder".');
  if (command === 'builder') {
    if (pays !== undefined && !isPayer(pays))
      throw new WrongUse(`"--pays" takes "sign-in" or "key", and not "${pays}".`);
    let between = '';
    const states = await checkEach(
      builders(pays === undefined ? {} : { pays }),
      process.cwd(),
      (state) => {
        if (values.json) return;
        console.log(between + builderAsText(state));
        between = '\n';
      },
    );
    if (!states.some(({ ready }) => ready)) process.exitCode = 1;
    return values.json ? JSON.stringify({ version: 1, builders: states }, null, 2) : undefined;
  }
  const result = await scan(process.cwd());
  return values.json ? JSON.stringify(result, null, 2) : asText(result);
}

/** A program that reads JSON gets JSON also when something is wrong. */
function explain(error: unknown, json: boolean): void {
  const { message, next } = asProblem(error);
  if (json) console.log(JSON.stringify({ version: 1, error: { message, next } }, null, 2));
  else console.error(`${oneLine(message)}\nNext: ${oneLine(next)}`);
  process.exitCode = error instanceof WrongUse ? 2 : 1;
}

// Whoever reads the output may stop early, such as "head". That is not an error.
process.stdout.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EPIPE') throw error;
});

const args = process.argv.slice(2);
try {
  const text = await answer(args);
  if (text !== undefined) console.log(text);
} catch (error) {
  explain(error, args.includes('--json'));
}
