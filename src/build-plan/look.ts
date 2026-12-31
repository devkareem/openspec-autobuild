// One look at everything that decides about a plan: the changes, their specs and the file. Before anything is
// concluded from it, it is taken anew, because a person can go on editing at any time.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { OpenSpec } from '../openspec/index.js';
import { scan, type ScannedChange } from '../project-scan/index.js';
import { checkOrder } from './check.js';
import { textOfPlan } from './disk.js';
import { checkCanBeEdited } from './edit.js';
import { readPlan, type Plan } from './file.js';
import type { Facts } from './grow.js';
import type { Needs } from './order.js';
import { needsFromSpecs, readSpecs } from './specs.js';

export interface Look {
  project: string;
  /** What is not finished, in the order in which it was created. */
  names: string[];
  changes: ScannedChange[];
  /** What is archived. It can still be in the plan. */
  finished: string[];
  fromSpecs: Needs;
  /** The file, when there is one and something is left to build. */
  text: string | undefined;
  plan: Plan | undefined;
}

/** The day on which OpenSpec made the change. Older ones have none, and come first. */
function createdAt(project: string, change: string): string {
  const file = join(project, 'openspec/changes', change, '.openspec.yaml');
  const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  return /^created:\s*["']?(\d{4}-\d\d-\d\d)/m.exec(text)?.[1] ?? '';
}

/** Finished means archived. The folder of an archived change begins with the day. */
function finishedIn(project: string): string[] {
  const folder = join(project, 'openspec/changes/archive');
  return existsSync(folder)
    ? readdirSync(folder).map((name) => name.replace(/^\d{4}-\d\d-\d\d-/, ''))
    : [];
}

/** A `Problem` says what is wrong in the file. The builders are only checked when they are given. */
export async function look(
  openspec: OpenSpec,
  folder: string,
  builders?: readonly string[],
): Promise<Look> {
  const { project, changes } = await scan(folder, openspec);
  const names = changes
    .map(({ name }) => name)
    .sort((a, b) => {
      const [one, other] = [createdAt(project, a), createdAt(project, b)];
      return one === other ? (a < b ? -1 : 1) : one < other ? -1 : 1;
    });
  const finished = finishedIn(project);
  // Then the plan matters no more, whatever is in it.
  const text = names.length ? textOfPlan(project) : undefined;
  const known = { changes: names, finished, builders };
  const plan = text === undefined ? undefined : readPlan(text, known);
  if (text !== undefined) checkCanBeEdited(text);
  const fromSpecs = needsFromSpecs(await readSpecs(openspec, project, names));
  if (plan) checkOrder(plan, names, fromSpecs);
  return { project, names, changes, finished, fromSpecs, text, plan };
}

/** The words of OpenSpec can be a whole page. The file only has their beginning, and the screen all of them. */
function inShort(message = 'It is not ready.'): string {
  const [line = ''] = message.split('\n');
  return line.length > 160 ? `${line.slice(0, 159)}…` : line;
}

export const factsOf = (
  { names, changes, fromSpecs }: Look,
  { proposed = new Map(), builder = '' }: { proposed?: Needs; builder?: string } = {},
): Facts => ({
  ...{ changes: names, fromSpecs, proposed, builder },
  notReady: new Map(
    changes
      .filter(({ state }) => state === 'not ready')
      .map(({ name, reasons }) => [name, inShort(reasons[0]?.message)]),
  ),
});
