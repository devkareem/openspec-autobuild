// Asks a session of the agent a question whose answer goes into the plan. What it says is a proposal: its form is
// checked here, and a person approves the plan.
//
// A session costs something. So its record and its answer are in the folder of the run, until the answer is in
// the plan. Whatever goes wrong in between, the next start goes on there.
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import {
  Run,
  stateAsText,
  type Agent,
  type Clock,
  type StepResult,
} from '../agent-sessions/index.js';
import { Problem } from '../messages/index.js';
import { runFolderOf } from '../run-folder/index.js';
import { throwAway } from '../safe-workspace/index.js';
import { saveForRun } from './disk.js';
import { AGAIN, PLAN } from './field.js';

/** What is the same for every question. */
export interface Asking {
  agent: Agent;
  project: string;
  /** The most that this may cost, as the agent reports it. */
  dollars: number;
  /** Gets one line whenever there is something to say. */
  onNews?: ((line: string) => void) | undefined;
  clock?: Clock | undefined;
}

export interface Question<Answer> extends Asking {
  /** Names the file in which the answer is kept. */
  name: 'answer' | 'checks';
  /** What it has to find out, such as "which changes need each other". */
  what: string;
  /** What a person can write into the plan instead, such as "the order". */
  instead: string;
  /** The same as long as the answer would be the same. */
  key: string;
  task: string;
  schema: object;
  /** What the person should know before it costs something. */
  before: string;
  /** Makes what the session reads in this folder, or goes on with what is there. Gives back where it works. */
  prepare: (folder: string) => Promise<string>;
  /** Why an answer cannot be used, in sentences for the next try and for the person. */
  wrongWith: (data: unknown, folder: string) => string[];
  /** Only called with an answer that can be used. */
  take: (data: unknown) => Answer;
}

/** So often it may answer until the answer can be used. */
const TRIES = 3;

/** Everything about the sessions that make a plan. */
const placeFor = (project: string) => join(runFolderOf(project), 'plan');
const answerFile = (project: string, name: string) => join(placeFor(project), `${name}.json`);
/** An answer that could not be used, until the same session has corrected it. */
const wrongFile = (project: string) => join(placeFor(project), 'wrong.json');

/** What is kept for this question, and not for an earlier one. */
function kept(file: string, key: string): unknown {
  try {
    const found = JSON.parse(readFileSync(file, 'utf8')) as { key: string; value: unknown };
    return found.key === key ? found.value : undefined;
  } catch {
    return undefined;
  }
}

/** That something cannot be kept is no reason to lose it now. */
function keep(file: string, key: string, value: unknown): void {
  try {
    saveForRun(file, JSON.stringify({ key, value }));
  } catch {
    // The next start then pays once more.
  }
}

/** The answer is in the plan now. */
export function forget(project: string, name: Question<unknown>['name']): void {
  rmSync(answerFile(project, name), { force: true });
}

/** An answer without spaces around its texts, before anybody looks at it. So all of its parts still fit together. */
function trimmed(data: unknown): unknown {
  if (typeof data === 'string') return data.trim();
  if (Array.isArray(data)) return data.map(trimmed);
  if (typeof data !== 'object' || data === null) return data;
  return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, trimmed(value)]));
}

/** What stopped the session, in the words of the run, but without its advice about going on. */
function stoppedBy(
  result: StepResult,
  { agent, dollars, what }: Question<unknown>,
  isTooMuch: boolean,
  record: string,
) {
  const more = `The record of the session is in ${record}.`;
  if (result.outcome !== 'paused') {
    const why = result.outcome === 'failed' ? result.reason : '';
    return new Problem(
      `${agent.name} could not find out ${what}: ${why}`,
      `${more} Look into it, and ${AGAIN}.`,
    );
  }
  const { message, next } = result.needsYou;
  if (isTooMuch)
    return new Problem(
      `The session reached its limit of ${dollars} dollars before it knew ${what}.`,
      `Allow more, such as with: openspec-autobuild plan --dollars ${dollars * 2}`,
    );
  const again = next.replace(/start the run again/i, AGAIN);
  return new Problem(message, `${again.charAt(0).toUpperCase()}${again.slice(1)} ${more}`);
}

/** A try that corrects the one before. */
interface Correcting {
  /** The number of this try. */
  tries: number;
  session: number;
  /** What was wrong with the answer before. */
  wrong: string[];
}

async function talk(question: Question<unknown>, folder: string): Promise<unknown> {
  const { agent, project, key, task, schema, what, dollars, onNews, clock } = question;
  const record = join(placeFor(project), 'record');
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
  const purpose = `find out ${what} (${key})`;
  let last = kept(wrongFile(project), key) as Correcting | undefined;
  // Without the session that gave it, nobody can correct it.
  if (!run.record.sessions.some(({ number }) => number === last?.session)) last = undefined;
  let wrong: string[] = [];
  for (let tries = last?.tries ?? 1; tries <= TRIES; tries++) {
    const result = await run.step({
      ...{ folder, readOnly: true, schema, name: 'openspec-autobuild plan' },
      ...(last
        ? {
            ...{ session: last.session, purpose: `${purpose}, try ${tries}` },
            prompt: `${task}\n\nYour last answer cannot be used, because of this:\n${last.wrong.map((text) => `- ${text}`).join('\n')}\n\nCorrect it, and give the whole answer again.`,
          }
        : { purpose, prompt: task }),
    });
    if (result.outcome !== 'done')
      throw stoppedBy(result, question, run.cost >= limits.dollars, record);
    const data = trimmed(result.data);
    wrong = question.wrongWith(data, folder);
    if (wrong.length > 0) {
      last = { tries: tries + 1, session: result.session ?? 0, wrong };
      if (tries < TRIES) keep(wrongFile(project), key, last);
      continue;
    }
    rmSync(wrongFile(project), { force: true });
    const isKnown = run.record.sessions.at(-1)?.cost !== null;
    onNews?.(
      isKnown
        ? `The session reported ${(run.cost - before).toFixed(2)} dollars. That is its own estimate and not a bill.`
        : `What the session cost is not known, because ${agent.name} does not report it.`,
    );
    return data;
  }
  // The next start begins anew.
  rmSync(wrongFile(project), { force: true });
  const [first = '', ...others] = wrong;
  throw new Problem(
    `${agent.name} gave no usable answer in ${TRIES} tries. ${first}${others.length ? ` There are ${others.length} more mistakes like this one.` : ''}`,
    `The record of the session is in ${record}. You can write ${question.instead} into ${PLAN} yourself, or ${AGAIN}.`,
  );
}

/** What a session says. It is asked only once for the same thing. A `Problem` says why nobody knows it. */
export async function ask<Answer>(question: Question<Answer>): Promise<Answer> {
  const { agent, project, name, key, onNews } = question;
  const file = answerFile(project, name);
  const known = kept(file, key) as Answer | undefined;
  if (known !== undefined) {
    onNews?.('No session is asked, because the answer of the last one is still there and fits.');
    return known;
  }
  // The plan can name an agent that is not on this computer. A run would try to start it for some minutes.
  await agent.version(project);
  onNews?.(question.before);
  const place = placeFor(project);
  const folder = await question.prepare(join(place, `reading-${key}`));
  const answer = question.take(await talk(question, folder));
  keep(file, key, answer);
  // Also those of plans that were interrupted. Their sessions are over since this one has begun.
  for (const one of readdirSync(place))
    if (one.startsWith('reading-')) await throwAway(join(place, one));
  return answer;
}
