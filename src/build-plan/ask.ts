// Lets a session read all changes and say which ones need each other. What it says is a proposal: names and
// form are checked here, and a person approves the plan.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Problem } from '../messages/index.js';
import { findOnPath, run as start, whyItFailed, withoutRepository } from '../programs/index.js';
import { digest, filesIn, printOf } from './disk.js';
import { AGAIN, PLAN } from './field.js';
import type { Need } from './file.js';
import { ask, forget, type Asking } from './talk.js';

export interface Question extends Asking {
  /** All changes that are not finished. */
  changes: readonly string[];
  finished: readonly string[];
}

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

/** It is in the plan now. */
export const forgetAnswer = (project: string) => {
  forget(project, 'answer');
};

/** Which changes need each other, as a session says. A `Problem` says why nobody knows it. */
export async function askForNeeds(question: Question): Promise<Map<string, Need[]>> {
  const { agent, project, changes, dollars } = question;
  const documents = documentsOf(project);
  const prints = documents.map((file) => [file, printOf(join(project, 'openspec', file))]);
  const needs = await ask<[string, Need[]][]>({
    ...question,
    ...{ name: 'answer', what: 'which changes need each other', instead: 'the order' },
    key: digest(JSON.stringify([changes, prints])).slice(0, 8),
    ...{ task: taskFor(changes), schema: schemaFor(changes) },
    before: `${agent.name} reads ${changes.length} changes now, to find out which of them need each other. That can take some minutes. It uses a little of your plan or key, and stops at ${dollars} dollars if it reports its cost.`,
    prepare: async (folder) => {
      await copyTo(folder, project, documents);
      return folder;
    },
    wrongWith: (data) => wrongWith(data, question),
    // A need of something that is finished is met.
    take: (data) =>
      (data as { changes: Answer }).changes.map(({ name, needs: all }) => [
        name,
        all.filter(({ change }) => changes.includes(change)),
      ]),
  });
  return new Map(needs);
}
