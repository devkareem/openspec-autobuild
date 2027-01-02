// Lets a session read the project and say how it is checked, and which of these commands erase data. What it says is
// a proposal: its form is checked here, each command is tried, and the person approves the plan.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { freshCopy } from '../safe-workspace/index.js';
import { asProblem } from '../messages/index.js';
import { digest } from './disk.js';
import { isNoName, type Check } from './file.js';
import { fill } from './fill.js';
import { ask, forget, type Asking } from './talk.js';

/** What a session finds out about a command. */
export interface Judged extends Pick<Check, 'tests' | 'prepares'> {
  proves: string;
  /** Null when it erases nothing. */
  erases: string | null;
}

/** What a session says about a check that it has found. */
export interface FoundCheck extends Judged, Pick<Check, 'name' | 'command' | 'beside'> {
  from: string;
}

export interface AboutChecks extends Asking {
  /** The state of the code that the session reads. */
  code: string;
}

const LONGEST_NAME = 40;
const LONGEST_COMMAND = 2000;
const LONGEST_SENTENCE = 300;

const SYSTEMS: Partial<Record<NodeJS.Platform, string>> = {
  win32: 'Windows, in cmd',
  darwin: 'macOS, in sh',
};
const SYSTEM = SYSTEMS[process.platform] ?? 'Linux, in sh';

const START = `This folder is a fresh copy of the last commit of a project. Only read its files. Do not start any command of the project, because one of them could erase data, and do not change anything.`;

const FIND = `Find out how this project is checked, so that a program can run the same checks after each change.

Look into the scripts of its packages, its make targets, the files of its continuous integration, and its documents, such as CLAUDE.md, AGENTS.md, CONTRIBUTING.md and README.md. When they disagree, the continuous integration counts most.

Name each command that has to pass before a change is finished, such as format, lint, types, build and tests. When one command only starts others, name the others and not that one, because then each gets its own time and a failure says more. When something has to run first that erases data, such as a reset of the database before its tests, join both with && to one command. Leave out what publishes, deploys, costs money or needs a person, and what changes files of the project, such as a formatter that writes. When nothing checks the project, give an empty list, and do not make up a command.

Say for each:

- "name": short, such as "lint" or "tests".
- "command": one line, as somebody types it in this folder. It runs on ${SYSTEM}. It has to end by itself, so it is no server and watches nothing, and it cannot ask anybody. When it starts something that goes on, such as containers, it also has to stop that.
- "from": the file of this folder in which you found it, or that shows that it is the usual command.
- "beside": the names of others in your answer that can run at the same time, because they use no port, no database and no file together that one of them writes. Leave it empty when you are not sure.`;

/** A check of the plan, and what was said last that it erases. */
export interface ToJudge extends Pick<Check, 'name' | 'command'> {
  before: string | undefined;
}

const judge = (given: readonly ToJudge[]) =>
  `A person has chosen these commands to check this project. Each of them runs in this folder, on ${SYSTEM}:

${given.map(({ name, command, before }, i) => `${i + 1}. ${JSON.stringify(name)}: ${command}${before === undefined ? '' : `\n   It was said before that it erases this: ${JSON.stringify(before)}`}`).join('\n')}

Find out what each of them does now. Answer once for each of them, with its number. When it still erases exactly what was said before, say that again to the letter.

Say for each:`;

const ABOUT_EACH = `- "proves": what is true when it passes, in one plain sentence, such as "The code follows the rules of the linter."
- "tests": true only when it runs tests.
- "prepares": true only for what the other commands need in a fresh copy, such as installing packages. Nothing is there that Git ignores. Such commands run first, in the order of the list.
- "erases": what it erases, resets or replaces outside of this folder, such as a database. Follow every script and file that it starts to the end. Say in one plain sentence which data that is and where, with the name of the database, its address, and the variables that hold the address, such as "The local database shop on port 5432, which DATABASE_URL names." Never write a password. When you are not sure, say what it could be. Give null, and no word such as "nothing", only when it erases nothing like that. Build results and caches in this folder do not count.`;

const TEXT = { type: 'string' };
const YES_OR_NO = { type: 'boolean' };
const JUDGED = { proves: TEXT, tests: YES_OR_NO, prepares: YES_OR_NO };
const ERASES = { erases: { type: ['string', 'null'] } };

/** An answer with a list of these. Codex wants every part of an object to be required. */
const schemaOf = (properties: Record<string, object>) => ({
  type: 'object',
  properties: {
    checks: {
      type: 'array',
      items: {
        ...{ type: 'object', properties, required: Object.keys(properties) },
        additionalProperties: false,
      },
    },
  },
  required: ['checks'],
  additionalProperties: false,
});
const FOUND = schemaOf({
  ...{ name: TEXT, command: TEXT, from: TEXT, beside: { type: 'array', items: TEXT } },
  ...JUDGED,
  ...ERASES,
});
const NUMBERED = schemaOf({ number: { type: 'integer' }, ...JUDGED, ...ERASES });

const isText = (value: unknown) => typeof value === 'string';
const isBoolean = (value: unknown) => typeof value === 'boolean';
const isJudged = (one: Record<string, unknown>) =>
  isText(one.proves) &&
  isBoolean(one.tests) &&
  isBoolean(one.prepares) &&
  (one.erases === null || isText(one.erases));
const isFound = (one: Record<string, unknown>) =>
  [one.name, one.command, one.from].every(isText) &&
  Array.isArray(one.beside) &&
  one.beside.every(isText) &&
  isJudged(one);
const isNumbered = (one: Record<string, unknown>) => Number.isInteger(one.number) && isJudged(one);

/** The list of an answer, when each of its entries has this form. */
function listIn<Entry>(
  data: unknown,
  isEntry: (one: Record<string, unknown>) => boolean,
): Entry[] | undefined {
  const { checks } = (data ?? {}) as { checks?: unknown };
  const isOne = (one: unknown) =>
    typeof one === 'object' && one !== null && isEntry(one as Record<string, unknown>);
  return Array.isArray(checks) && checks.every(isOne) ? (checks as Entry[]) : undefined;
}

/** How long a check may take that nobody has set a limit for. One that hangs costs this time once. */
const MINUTES = 30;

export const asCheck = ({ erases, ...found }: FoundCheck): Check => ({
  ...{ ...found, minutes: MINUTES, erasesData: erases !== null },
  ...(erases === null ? {} : { erases }),
  ...{ repairFirst: false, leaveOut: false, try: true },
});

/**
 * Tries to write these checks into a plan and to read them again. So an answer that is taken can always be written
 * down, whatever is in it. One that is kept and cannot be written would stop every later start.
 */
function unwritable(checks: readonly FoundCheck[]): string[] {
  try {
    fill('version: 1\nbuilder: Codex\n', checks.map(asCheck));
    return [];
  } catch (error) {
    return [`This cannot be written into the plan: ${asProblem(error).message}`];
  }
}

const NO_FORM = ['The answer does not have the form that was asked for.'];
const isLine = (value: string, most: number) =>
  /[\p{L}\p{N}]/u.test(value) && !/[\r\n]/.test(value.trim()) && value.length <= most;
const say = (isWrong: boolean, what: string) => (isWrong ? [what] : []);

function wrongWithJudged(name: string, { proves, erases }: Judged): string[] {
  const sentence = `is not one sentence of up to ${LONGEST_SENTENCE} letters.`;
  return [
    ...say(!isLine(proves, LONGEST_SENTENCE), `What "${name}" proves ${sentence}`),
    ...say(
      erases !== null && (!isLine(erases, LONGEST_SENTENCE) || isNoName(erases)),
      `What "${name}" erases ${sentence} Give null when it erases nothing.`,
    ),
  ];
}

/** Why the checks that a session has found cannot be used, in sentences for the next try and for the person. */
export function wrongWithFound(data: unknown, folder: string): string[] {
  const checks = listIn<FoundCheck>(data, isFound);
  if (!checks) return NO_FORM;
  const names = checks.map(({ name }) => name);
  const wrong = checks.flatMap((check, i) => {
    const { name, command, from, beside } = check;
    if (!isLine(name, LONGEST_NAME))
      return [`The name "${name}" is not one line of up to ${LONGEST_NAME} letters.`];
    const other = beside.find((one) => one === name || !names.includes(one));
    const isInside = !/^(?:[\\/]|[A-Za-z]:)/.test(from) && !from.split(/[\\/]/).includes('..');
    return [
      ...say(names.indexOf(name) < i, `"${name}" is there twice.`),
      ...say(!isLine(command, LONGEST_COMMAND), `The command of "${name}" is not one line.`),
      ...say(
        !from.trim() || !isInside || !existsSync(join(folder, from)),
        `"${name}" is said to be from "${from}", and there is no such file in this folder.`,
      ),
      ...say(
        other !== undefined,
        `"${name}" cannot run beside "${other ?? ''}", which is no other check of the answer.`,
      ),
      ...wrongWithJudged(name, check),
    ];
  });
  return wrong.length ? wrong : unwritable(checks);
}

/** The same for an answer about the checks of a person. */
export function wrongWithAnswers(data: unknown, given: readonly Pick<Check, 'name'>[]): string[] {
  const answers = listIn<Judged & { number: number }>(data, isNumbered);
  if (!answers) return NO_FORM;
  const numbers = answers.map(({ number }) => number);
  const wrong = [
    ...given.flatMap((_, i) => say(!numbers.includes(i + 1), `Number ${i + 1} is missing.`)),
    ...answers.flatMap((answer, i) => {
      const { number } = answer;
      const check = given[number - 1];
      if (!check) return [`There is no command with the number ${number}.`];
      if (numbers.indexOf(number) < i) return [`Number ${number} is there twice.`];
      return wrongWithJudged(check.name, answer);
    }),
  ];
  const asFound = answers.map(({ number, ...answer }) => ({
    ...{ ...answer, name: String(number), command: 'x', from: 'x', beside: [] },
  }));
  return wrong.length ? wrong : unwritable(asFound);
}

/** The answer is in the plan now. */
export const forgetChecks = (project: string) => {
  forget(project, 'checks');
};

const asking = (about: AboutChecks, doing: string) => ({
  ...about,
  ...({ name: 'checks', instead: 'the checks' } as const),
  before: `${about.agent.name} ${doing}. That can take some minutes. It uses a little of your plan or key, and stops at ${about.dollars} dollars if it reports its cost.`,
  prepare: (folder: string) => freshCopy(about.project, folder),
});

/** How the project is checked, as a session says. A `Problem` says why nobody knows it. */
export const findChecks = (about: AboutChecks): Promise<FoundCheck[]> =>
  ask<FoundCheck[]>({
    ...asking(about, 'looks now for the commands that check this project'),
    what: 'how this project is checked',
    key: digest(about.code).slice(0, 8),
    ...{ task: [START, FIND].join('\n\n') + `\n${ABOUT_EACH}`, schema: FOUND },
    wrongWith: wrongWithFound,
    take: (data) => (data as { checks: FoundCheck[] }).checks,
  });

/** What these checks do, in their order, as a session says. They are in the plan already. */
export const judgeChecks = (about: AboutChecks, given: readonly ToJudge[]): Promise<Judged[]> =>
  ask<Judged[]>({
    ...asking(
      about,
      `looks at ${given.length === 1 ? 'a check' : `${given.length} checks`} of the plan now, to find out if one erases data. The command or your last commit is new`,
    ),
    what: 'what the checks of the plan do',
    key: digest(JSON.stringify([about.code, judge(given)])).slice(0, 8),
    ...{ task: [START, judge(given)].join('\n\n') + `\n\n${ABOUT_EACH}`, schema: NUMBERED },
    wrongWith: (data) => wrongWithAnswers(data, given),
    take: (data) => {
      const { checks } = data as { checks: (Judged & { number: number })[] };
      return checks.toSorted((a, b) => a.number - b.number);
    },
  });
