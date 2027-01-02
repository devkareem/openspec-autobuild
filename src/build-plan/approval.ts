// A person approves the plan as it is. So there is a fingerprint of each file that they approved, and a later
// edit of any of them is noticed and named. All of it is in the folder of the run and not in the project.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Problem, some } from '../messages/index.js';
import { findOpenSpec } from '../openspec/index.js';
import { runFolderOf } from '../run-folder/index.js';
import { findCopy } from '../safe-workspace/index.js';
import { digest, filesIn, printOf, saveForRun, textOfPlan } from './disk.js';
import { PLAN } from './field.js';
import { readPlan, type Plan, type PlannedChange } from './file.js';
import { grow } from './grow.js';
import { factsOf, look } from './look.js';
import { openQuestions, type CheckQuestion } from './questions.js';

/** The fingerprint of each file, by its path in the project. */
type Prints = Record<string, string>;

export interface Approval {
  version: 1;
  /** Only so that a person can tell whose folder this is. */
  project: string;
  /** When, such as 2026-01-05T10:00:00.000Z. */
  approved: string;
  files: Prints;
}

const folderOf = (project: string, change: string) => join(project, 'openspec/changes', change);

/** What a run builds, from first to last. A finished change can still be in the plan, and its folder is gone. */
export const builtIn = (project: string, { order, notReady }: Plan): PlannedChange[] =>
  order.filter(
    ({ name, leaveOut }) =>
      !leaveOut && !Object.hasOwn(notReady, name) && existsSync(folderOf(project, name)),
  );

/** The plan and every file of the changes that a run would build. */
export function printsOf(project: string, plan: Plan): Prints {
  const prints: Prints = { [PLAN]: printOf(join(project, PLAN)) };
  for (const { name } of builtIn(project, plan))
    for (const file of filesIn(folderOf(project, name)))
      prints[`openspec/changes/${name}/${file}`] = printOf(join(folderOf(project, name), file));
  // Always in the same order, because the code is made from all of them.
  return Object.fromEntries(Object.entries(prints).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** Short enough to type. It belongs to these files as they are, and to nothing else. */
export const codeOf = (prints: Prints) => digest(JSON.stringify(prints)).slice(0, 6);

/** What is different now, such as "openspec/autobuild.yaml (edited)". */
export function differences(before: Prints, now: Prints): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(now)])].sort().flatMap((file) => {
    if (before[file] === now[file]) return [];
    const how = before[file] === undefined ? 'new' : now[file] === undefined ? 'gone' : 'edited';
    return [`${file} (${how})`];
  });
}

const fileOf = (project: string) => join(runFolderOf(project), 'approval.json');

/** Undefined when nobody has approved a plan of this project, or nobody can tell. */
export function approvalOf(project: string): Approval | undefined {
  try {
    const found = JSON.parse(readFileSync(fileOf(project), 'utf8')) as Approval;
    return (found.version as number) === 1 && typeof found.files === 'object' ? found : undefined;
  } catch {
    return undefined;
  }
}

/** In the time of this computer, such as 2026-01-05 14:05. */
export const inWords = (time: string) =>
  new Date(time).toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' });

const LOOK = 'Look at it with "openspec-autobuild plan". That also shows how to approve it.';

const noPlan = (project: string) =>
  new Problem(`There is no plan in ${project} yet.`, 'Make one with: openspec-autobuild plan');

const namesOf = (open: readonly CheckQuestion[]) => {
  const names = open.flatMap(({ check }) => check ?? []);
  return names.length ? `: ${some(names)}` : '';
};

/**
 * Notes that the person agrees to the plan with this code, which they have seen. The code says that nothing was
 * edited since then. That the plan is right is looked up here once more, because somebody can also have edited
 * something while the plan was made.
 */
export async function approve(folder: string, code: string): Promise<Approval> {
  const now = await look(await findOpenSpec(folder), folder);
  const { project, plan, text } = now;
  if (now.names.length === 0)
    throw new Problem(
      'Nothing is left to build, so there is nothing to approve.',
      'Plan a change with OpenSpec first.',
    );
  if (!plan) throw noPlan(project);
  const files = printsOf(project, plan);
  if (codeOf(files) !== code.trim().toLowerCase())
    throw new Problem(`The code "${code}" does not belong to the plan as it is now.`, LOOK);
  if (grow(text, factsOf(now)).text !== text)
    throw new Problem('The plan does not fit the changes of this project any more.', LOOK);
  const open = await openQuestions(project, plan);
  if (open.length)
    throw new Problem(`The questions about the checks are still open${namesOf(open)}.`, LOOK);
  const approval: Approval = { version: 1, project, approved: new Date().toISOString(), files };
  saveForRun(fileOf(project), `${JSON.stringify(approval, null, 2)}\n`);
  return approval;
}

/**
 * The plan that a person has approved, with only what is built, from first to last, and only the checks that they
 * want. Every run starts with this. A `Problem` says that nobody has approved it, or what is different since then.
 */
export async function approvedPlan(project: string): Promise<Plan> {
  const text = textOfPlan(project);
  if (text === undefined) throw noPlan(project);
  const plan = readPlan(text);
  const approval = approvalOf(project);
  if (!approval) throw new Problem('Nobody has approved the plan of this project yet.', LOOK);
  const different = differences(approval.files, printsOf(project, plan));
  if (different.length)
    throw new Problem(
      `The plan was approved at ${inWords(approval.approved)}, and this has changed since: ${some(different)}.`,
      `It needs a new approval. ${LOOK}`,
    );
  // Once a run has its copy, it works with the commit that it began with, and notices no later one.
  const open = findCopy(project) ? [] : await openQuestions(project, plan);
  if (open.length)
    throw new Problem(
      `The plan was approved at ${inWords(approval.approved)}, but since then there is a new question about its checks${namesOf(open)}.`,
      `Your last commit or one of your settings is another one now. ${LOOK}`,
    );
  const checks = plan.checks.filter(({ leaveOut }) => !leaveOut);
  return { ...plan, checks, order: builtIn(project, plan) };
}
