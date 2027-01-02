#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { parse } from 'node:path';
import { parseArgs } from 'node:util';
import { builderAsText, builders, checkEach, type Payer } from '../agent-sessions/index.js';
import {
  approve,
  approvedPlan,
  leftAsText,
  makePlan,
  planAsText,
  removeLeft,
} from '../build-plan/index.js';
import { asProblem, oneLine, Problem } from '../messages/index.js';
import { withoutRepository } from '../programs/index.js';
import { asText, scan } from '../project-scan/index.js';
import {
  copiesWithoutProject,
  madeAsText,
  makeCopy,
  notPassedOn,
  removeCopy,
  removedAsText,
} from '../safe-workspace/index.js';

const HELP = `Builds, tests and reviews all planned OpenSpec changes, one after another, while you are away.
So far it can list them, try the coding agent that will do the work, plan their order, find and try
the checks of your project, and make the copy of it that the work happens in.

Usage: openspec-autobuild [command] [options]

Commands:
  scan           List every change that is not finished, its state, and what stops it.
                 This is also what happens without a command. It changes nothing.
  builder        Prove with one tiny session each that Claude Code and Codex are here, signed
                 in, and able to work without you. One of them is enough. This uses a little of
                 your plans or keys.
  plan           Write the order of all changes into openspec/autobuild.yaml, with a reason for
                 each need, and show it. The file belongs to you: change it, and start this again.
                 When a change is new in it, a session of your coding agent reads all of them.
                 Another one finds the commands that check your project. Each is tried once in a
                 copy that is thrown away, and you are asked before one that erases data.
  approve <code> Agree to the plan as "plan" has shown it, with the code from there. It needs a new
                 approval when you edit it or a change in it. Before the copy of a run is made, a
                 new commit does that too, and so does another value that the plan passes on.
  copy           Make the copy of your project that a run works in, from your last commit and with
                 the ignored files that the approved plan names. Your own files and branches stay
                 as they are.
  clean          Remove this copy, and what interrupted tries of checks have left. It stays as long as a program uses it. It also stays when it can
                 hold work that is not in your repository, and then you get the reason and can delete
                 its folder yourself.

Options:
  --json         Give the answer as JSON, for agents and scripts
  --pays <who>   For "builder" and "plan": "sign-in" for your own sign-in in each agent, which is
                 what happens without this option, or "key" for the API keys in this terminal:
                 ANTHROPIC_API_KEY for Claude Code, and CODEX_API_KEY for Codex
  --dollars <n>  For "plan": the most that each of its sessions may cost, as the agent reports it.
                 Without this option, 5. Codex does not report it, so there it has no effect
  --folder <f>   For "copy": the folder in which the copy gets a new folder of its own, such as on
                 another drive. Without this option, in your home folder under .openspec-autobuild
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
        dollars: { type: 'string' },
        folder: { type: 'string' },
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

/** What was said before the end, for a program that reads JSON. It matters also when the end is an error. */
const news: string[] = [];

const COMMANDS = ['scan', 'builder', 'plan', 'approve', 'copy', 'clean'];

type Values = ReturnType<typeof read>['values'];

/** Who pays, as the settings of the agents want it. */
function payer({ pays }: Values): { pays?: Payer } {
  if (pays === undefined) return {};
  if (pays === 'sign-in' || pays === 'key') return { pays };
  throw new WrongUse(`"--pays" takes "sign-in" or "key", and not "${pays}".`);
}

async function checkBuilders(values: Values): Promise<string | undefined> {
  let between = '';
  const states = await checkEach(builders(payer(values)), process.cwd(), (state) => {
    if (values.json) return;
    console.log(between + builderAsText(state));
    between = '\n';
  });
  if (!states.some(({ ready }) => ready)) process.exitCode = 1;
  return values.json ? JSON.stringify({ version: 1, builders: states }, null, 2) : undefined;
}

async function plan(values: Values): Promise<string> {
  const dollars = Number(values.dollars ?? 5);
  if (!(dollars > 0 && Number.isFinite(dollars)))
    throw new WrongUse(`"--dollars" takes a number above zero, and not "${values.dollars ?? ''}".`);
  // The session works in a folder of its own, so no variable may lead it to the repository of the person.
  const env = withoutRepository(process.env);
  let between = '';
  const shown = await makePlan({
    ...{ folder: process.cwd(), agents: builders({ ...payer(values), env }), dollars },
    onNews: (line) => {
      news.push(line);
      if (values.json) return;
      console.log(oneLine(line));
      between = '\n';
    },
  });
  if (values.json) return JSON.stringify(shown ?? { version: 1, order: [], apart: [] }, null, 2);
  return shown
    ? between + planAsText(shown)
    : 'Nothing is left to build, so there is nothing to plan. This project has no unfinished changes.';
}

async function copy(values: Values): Promise<string> {
  if (values.folder === '') throw new WrongUse('"--folder" needs the path of a folder.');
  const { project } = await scan(process.cwd());
  // Approving a plan is the yes to each file and variable that it names.
  const { files, values: names } = await approvedPlan(project);
  const agreed = { files, values: names };
  const { folder } = values;
  const made = await makeCopy({ project, agreed, ...(folder === undefined ? {} : { folder }) });
  const open = await notPassedOn(project, agreed);
  return values.json
    ? JSON.stringify({ version: 1, ...made, notPassedOn: open }, null, 2)
    : madeAsText(made, open);
}

async function clean(values: Values): Promise<string> {
  const folder = process.cwd();
  // The copy stays as long as a program stands in it, and this one can do that itself.
  process.chdir(parse(folder).root);
  // First of all, because the copy of a run can have a reason to stay.
  const left = await removeLeft();
  if (!values.json)
    leftAsText(left).forEach((line) => {
      console.log(oneLine(line));
    });
  const removed = await removeCopy(folder);
  const others = removed ? [] : copiesWithoutProject();
  const withoutProject = others.map(({ project, folder }) => ({ project, folder }));
  return values.json
    ? JSON.stringify({ version: 1, removed: removed ?? null, withoutProject, left }, null, 2)
    : removedAsText(removed, others, left.removed.length + left.kept.length > 0);
}

async function answer(args: string[]): Promise<string | undefined> {
  const { values, positionals } = read(args);
  if (values.help) return HELP;
  if (values.version) return version();
  const [command = 'scan', ...words] = positionals;
  if (!COMMANDS.includes(command)) throw new WrongUse(`There is no command "${command}".`);
  const [code, ...rest] = command === 'approve' ? words : [undefined, ...words];
  if (rest.length)
    throw new WrongUse(
      command === 'approve'
        ? `"approve" takes one code, and not "${words.join(' ')}".`
        : `"${command}" takes no further words, such as "${rest.join(' ')}".`,
    );
  if (values.pays !== undefined && command !== 'builder' && command !== 'plan')
    throw new WrongUse('The option "--pays" belongs to the commands "builder" and "plan".');
  if (values.dollars !== undefined && command !== 'plan')
    throw new WrongUse('The option "--dollars" belongs to the command "plan".');
  if (values.folder !== undefined && command !== 'copy')
    throw new WrongUse('The option "--folder" belongs to the command "copy".');
  switch (command) {
    case 'builder':
      return checkBuilders(values);
    case 'plan':
      return plan(values);
    case 'copy':
      return copy(values);
    case 'clean':
      return clean(values);
    case 'approve': {
      if (code === undefined)
        throw new WrongUse('"approve" needs the code that "openspec-autobuild plan" shows.');
      const { project, approved } = await approve(process.cwd(), code);
      return values.json
        ? JSON.stringify({ version: 1, project, approved }, null, 2)
        : 'You approved the plan. It needs a new approval when you edit it or a change in it. Before the copy of a run is made, a new commit does that too, and so does another value that the plan passes on.';
    }
    default: {
      const result = await scan(process.cwd());
      return values.json ? JSON.stringify(result, null, 2) : asText(result);
    }
  }
}

/** A program that reads JSON gets JSON also when something is wrong. */
function explain(error: unknown, json: boolean): void {
  const { message, next } = asProblem(error);
  const told = news.length ? { news } : {};
  if (json) console.log(JSON.stringify({ version: 1, error: { message, next }, ...told }, null, 2));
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
