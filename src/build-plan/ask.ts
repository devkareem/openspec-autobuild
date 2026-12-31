// Lets a session read all changes and say which ones need each other. What it says is a proposal: names and
// form are checked here, and a person approves the plan.
//
// A session costs something. So its record and its answer are in the folder of the run, until the answer is in
// the plan. Whatever goes wrong in between, the next start goes on there.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  Run,
  stateAsText,
  type Agent,
  type Clock,
  type StepResult,
} from '../agent-sessions/index.js';
import { Problem } from '../messages/index.js';
import { findOnPath, run as start, whyItFailed, withoutRepository } from '../programs/index.js';
import { runFolderOf } from '../run-folder/index.js';
import { digest, filesIn, printOf, remove, saveForRun } from './disk.js';
import { AGAIN, PLAN } from './field.js';
import type { Need } from './file.js';

export interface Question {
  agent: Agent;
  project: string;
  /** All changes that are not finished. */
  changes: readonly string[];
  finished: readonly string[];
  /** The most that this may cost, as the agent reports it. */
  dollars: number;
  /** Gets one line whenever there is something to say. */
  onNews?: ((line: string) => void) | undefined;
  clock?: Clock | undefined;
}

/** So often it may answer until the answer can be used. */
const TRIES = 3;
/** A reason is one sentence. */
const LONGEST_REASON = 300;

const taskFor = (
  changes: readonly string[],
) => `Find out in which order the planned changes of this project can be built. Read every change in openspec/changes: its proposal, its design, its tasks and its specs. What the project can do already is in openspec/specs. This folder is a copy that has only these documents and not the code. Do not change anything.

These are the changes:
${changes.map((name) => `- ${name}`).join('\n')}

Say for each of them which others of this list have to be finished before it can be built.

- A change needs another one when it uses, extends or changes something that the other one makes and that the project does not have yet. Working on the same files is no need.
- Name only what a change needs directly. When A needs B and B needs C, name C for A only if A itself uses something of C.
- Give the reason for each need in one plain sentence that says what the change uses from the other one. A person decides with it if the need is real.
- Put every change of the list into your answer once, also when it needs nothing.
- When two changes really need each other, name both needs. Do not guess which one is wrong.`;

/** With the names in it, an agent can hardly invent one. */
const schemaFor = (changes: readonly string[]) => {
  const name = { type: 'string', enum: [...changes] };
  const need = {
    type: 'object',
    properties: {
      change: { ...name, description: 'The change that has to be finished before.' },
      why: { type: 'string', description: 'What is used from it, in one plain sentence.' },
    },
    required: ['change', 'why'],
    additionalProperties: false,
  };
  return {
    type: 'object',
    properties: {
      changes: {
        type: 'array',
        items: {
          type: 'object',
          properties: { name, needs: { type: 'array', items: need } },
          required: ['name', 'needs'],
          additionalProperties: false,
        },
      },
    },
    required: ['changes'],
    additionalProperties: false,
  };
};

type Answer = { name: string; needs: Need[] }[];

function isAnswer(data: unknown): data is { changes: Answer } {
  const has = (value: unknown, key: string, is: (inner: unknown) => boolean) =>
    typeof value === 'object' && value !== null && is((value as Record<string, unknown>)[key]);
  const isText = (value: unknown) => typeof value === 'string';
  const isListOf = (is: (entry: unknown) => boolean) => (value: unknown) =>
    Array.isArray(value) && value.every(is);
  const isNeed = (value: unknown) => has(value, 'change', isText) && has(value, 'why', isText);
  const isChange = (value: unknown) =>
    has(value, 'name', isText) && has(value, 'needs', isListOf(isNeed));
  return has(data, 'changes', isListOf(isChange));
}

/** Why an answer cannot be used, in sentences for the next try and for the person. */
export function wrongWith(
  data: unknown,
  { changes, finished }: Pick<Question, 'changes' | 'finished'>,
): string[] {
  if (!isAnswer(data)) return ['The answer does not have the form that was asked for.'];
  const names = data.changes.map(({ name }) => name);
  const isSecond = (all: readonly string[], i: number) => all.indexOf(all[i] ?? '') < i;
  return [
    ...changes.filter((name) => !names.includes(name)).map((name) => `"${name}" is missing.`),
    ...data.changes.flatMap(({ name, needs }, i) => {
      if (!changes.includes(name)) return [`"${name}" is no change of the list.`];
      if (isSecond(names, i)) return [`"${name}" is there twice.`];
      const others = needs.map(({ change }) => change);
      return needs.flatMap(({ change, why }, j) => {
        const says = `"${name}" needs "${change}"`;
        if (change === name) return [`"${name}" cannot need itself.`];
        if (![...changes, ...finished].includes(change))
          return [`${says}, which is no change of the list.`];
        if (isSecond(others, j)) return [`${says} twice.`];
        const isSentence =
          /\p{L}/u.test(why) && !why.trim().includes('\n') && why.length <= LONGEST_REASON;
        return isSentence
          ? []
          : [`The reason why ${says} is not one sentence of up to ${LONGEST_REASON} letters.`];
      });
    }),
  ];
}

/**
 * What a session reads: the documents that a person has planned with. Left out are the old changes, which are
 * finished and only cost time, and the plan that is there, so that the session does not repeat it.
 */
const documentsOf = (project: string) =>
  filesIn(join(project, 'openspec'), (path) =>
    ['changes/archive', PLAN.replace('openspec/', '')].includes(path),
  );

/**
 * Makes a copy of these documents. The session cannot change the real ones, and the person can go on editing
 * them meanwhile.
 */
async function copyTo(folder: string, project: string, documents: readonly string[]) {
  for (const file of documents) {
    const target = join(folder, 'openspec', file);
    mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
    // Only the content, because a file that may only be read could not be replaced or removed here.
    writeFileSync(target, readFileSync(join(project, 'openspec', file)));
  }
  // A session that may only read needs a repository of its own.
  if (existsSync(join(folder, '.git/HEAD'))) return;
  const git = findOnPath('git');
  const env = withoutRepository(process.env);
  const made = git && (await start(git, ['init', '--quiet'], { cwd: folder, env }));
  if (!made || made.code !== 0)
    throw new Problem(
      `Git could not make a repository in ${folder}: ${made ? whyItFailed(made) : 'It was not found.'}`,
      `See if "git init" works in a new folder, and ${AGAIN}.`,
    );
}

/** What stopped the session, in the words of the run, but without its advice about going on. */
function stoppedBy(
  result: StepResult,
  { agent, dollars }: Question,
  isTooMuch: boolean,
  record: string,
) {
  const more = `The record of the session is in ${record}.`;
  if (result.outcome !== 'paused') {
    const why = result.outcome === 'failed' ? result.reason : '';
    return new Problem(
      `${agent.name} could not find out which changes need each other: ${why}`,
      `${more} Look into it, and ${AGAIN}.`,
    );
  }
  const { message, next } = result.needsYou;
  if (isTooMuch)
    return new Problem(
      `The session reached its limit of ${dollars} dollars before it knew which changes need each other.`,
      `Allow more, such as with: openspec-autobuild plan --dollars ${dollars * 2}`,
    );
  const again = next.replace(/start the run again/i, AGAIN);
  return new Problem(message, `${again.charAt(0).toUpperCase()}${again.slice(1)} ${more}`);
}

async function talk(question: Question, key: string, folder: string, record: string) {
  const { agent, changes, dollars, onNews, clock } = question;
  const task = taskFor(changes);
  const limits: { dollars?: number } = {};
  const run = new Run({
    ...{ agent, folder: record, limits },
    ...(clock ? { clock } : {}),
    onState: (state) => {
      if (state.is === 'waiting') onNews?.(stateAsText(state));
    },
  });
  // The record has the sessions of all plans of this project, and each start may cost this much.
  const before = run.cost;
  limits.dollars = before + dollars;
  // The same question goes on where it stopped, and another one begins anew.
  const purpose = `find out which changes need each other (${key})`;
  let wrong: string[] = [];
  let session: number | undefined;
  for (let tries = 1; tries <= TRIES; tries++) {
    const result = await run.step({
      ...{ folder, readOnly: true, schema: schemaFor(changes), name: 'openspec-autobuild plan' },
      ...(session === undefined ? {} : { session }),
      ...(tries === 1
        ? { purpose, prompt: task }
        : {
            purpose: `${purpose}, try ${tries}`,
            prompt: `${task}\n\nYour last answer cannot be used, because of this:\n${wrong.map((text) => `- ${text}`).join('\n')}\n\nCorrect it, and give the whole answer again.`,
          }),
    });
    if (result.outcome !== 'done')
      throw stoppedBy(result, question, run.cost >= limits.dollars, record);
    ({ session } = result);
    wrong = wrongWith(result.data, question);
    if (wrong.length > 0) continue;
    const isKnown = run.record.sessions.at(-1)?.cost !== null;
    onNews?.(
      isKnown
        ? `The session reported ${(run.cost - before).toFixed(2)} dollars. That is its own estimate and not a bill.`
        : `What the session cost is not known, because ${agent.name} does not report it.`,
    );
    return (result.data as { changes: Answer }).changes;
  }
  const [first = '', ...others] = wrong;
  throw new Problem(
    `${agent.name} gave no usable answer in ${TRIES} tries. ${first}${others.length ? ` There are ${others.length} more mistakes like this one.` : ''}`,
    `The record of the session is in ${record}. You can write the order into ${PLAN} yourself, or ${AGAIN}.`,
  );
}

/** Everything about the sessions that make a plan. */
const placeFor = (project: string) => join(runFolderOf(project), 'plan');
const answerFile = (project: string) => join(placeFor(project), 'answer.json');

/** The answer that is not in a plan yet, when the documents are still the same that the session has read. */
function keptAnswer(project: string, key: string): Map<string, Need[]> | undefined {
  try {
    const kept = JSON.parse(readFileSync(answerFile(project), 'utf8')) as {
      key: string;
      needs: [string, Need[]][];
    };
    return kept.key === key ? new Map(kept.needs) : undefined;
  } catch {
    return undefined;
  }
}

/** It is in the plan now. */
export function forgetAnswer(project: string): void {
  rmSync(answerFile(project), { force: true });
}

/** Which changes need each other, as a session says. A `Problem` says why nobody knows it. */
export async function askForNeeds(question: Question): Promise<Map<string, Need[]>> {
  const { agent, project, changes, dollars, onNews } = question;
  const documents = documentsOf(project);
  const prints = documents.map((file) => [file, printOf(join(project, 'openspec', file))]);
  const key = digest(JSON.stringify([changes, prints])).slice(0, 8);
  const kept = keptAnswer(project, key);
  if (kept) {
    onNews?.('No session is asked, because the answer of the last one is still there and fits.');
    return kept;
  }
  // The plan can name an agent that is not on this computer. A run would try to start it for some minutes.
  await agent.version(project);
  onNews?.(
    `${agent.name} reads ${changes.length} changes now, to find out which of them need each other. That can take some minutes. It uses a little of your plan or key, and stops at ${dollars} dollars if it reports its cost.`,
  );
  const place = placeFor(project);
  const folder = join(place, `reading-${key}`);
  await copyTo(folder, project, documents);
  const answer = await talk(question, key, folder, join(place, 'record'));
  // A need of something that is finished is met.
  const needs = answer.map(({ name, needs: all }): [string, Need[]] => [
    name,
    all
      .filter(({ change }) => changes.includes(change))
      .map(({ change, why }) => ({ change, why: why.trim() })),
  ]);
  try {
    saveForRun(answerFile(project), JSON.stringify({ key, needs }));
  } catch {
    // The answer is here, and that it cannot be kept is no reason to lose it.
  }
  // Also those of plans that were interrupted. Their sessions are over since this one has begun.
  for (const name of readdirSync(place)) if (name.startsWith('reading-')) remove(join(place, name));
  return new Map(needs);
}
