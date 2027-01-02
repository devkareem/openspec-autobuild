// Writes the checks into the file of the plan. Most of it belongs to the person, and the program only writes what
// it has found out.
import { Problem } from '../messages/index.js';
import { savePlan, textOfPlan } from './disk.js';
import { addChecks, asValue, setField, type Lines } from './edit.js';
import { AGAIN, PLAN } from './field.js';
import { readPlan, type Check, type Plan } from './file.js';
import { says } from './grow.js';
import type { Memory, Tried } from './known.js';
import type { Given } from './values.js';

const linesOf = (check: Check): Lines => [
  ['name', asValue(check.name)],
  ['command', asValue(check.command)],
  ...(check.from === undefined ? [] : [['from', asValue(check.from)] as const]),
  ...(check.proves === undefined ? [] : [['proves', asValue(check.proves)] as const]),
  ...(check.tests ? [['tests', asValue(true)] as const] : []),
  ...(check.prepares ? [['prepares', asValue(true)] as const] : []),
  ['minutes', asValue(check.minutes)],
  ...(check.beside.length ? [['beside', asValue(check.beside)] as const] : []),
  ...(check.erasesData ? [['erases_data', asValue(check.erases ?? true)] as const] : []),
  ...(check.seconds === undefined ? [] : [['seconds', asValue(check.seconds)] as const]),
  ...(check.failed === undefined ? [] : [['failed', asValue(check.failed)] as const]),
];

/** What the program can write into a check that is there. All else belongs to the person. */
const OWN = ['proves', 'tests', 'prepares', 'erases_data', 'seconds', 'failed'];

/**
 * The text with these checks, which are those of the text in the same order, or new ones when it has none. Every line
 * that a person wrote stays. A check is found by its place, because its name can be written in many ways.
 */
export function fill(text: string, wanted: readonly Check[]): string {
  const before = readPlan(text);
  let after = before.hasChecks ? text : addChecks(text, wanted.map(linesOf));
  for (const [i, old] of before.checks.entries()) {
    const [now, then] = [wanted[i] ?? old, old].map((one) => new Map(linesOf(one)));
    for (const field of OWN)
      if (now?.get(field) !== then?.get(field)) after = setField(after, i, field, now?.get(field));
  }
  if (after === text || says(after, { ...before, checks: [...wanted], hasChecks: true }))
    return after;
  throw new Problem(
    `The checks in ${PLAN} are written in a way in which this program cannot add to them.`,
    `Write each check and each of its fields on a line of its own, as docs/plan-file.md shows it, and ${AGAIN}.`,
  );
}

/** The plan as it is in the file now. The person can edit it at any time. */
export function readNow(project: string): { text: string; plan: Plan } {
  const text = textOfPlan(project);
  if (text === undefined)
    throw new Problem(
      `The file ${PLAN} is not there any more.`,
      `Put it back, or ${AGAIN}. That makes a new plan.`,
    );
  return { text, plan: readPlan(text) };
}

/** Changes the checks in the file, and writes nothing when they are right already. */
export function change(project: string, how: (plan: Plan, text: string) => Check[]): void {
  const { text, plan } = readNow(project);
  const after = fill(text, how(plan, text));
  if (after !== text) savePlan(project, after);
}

/** With how it went on this computer. The file can come from another one, or its command can be a new one. */
function asTried(check: Check, tried: Tried | undefined): Check {
  const now = { ...check };
  delete now.seconds;
  delete now.failed;
  if (!tried) return now;
  const why = tried.failed === undefined ? {} : { failed: tried.failed };
  return { ...now, seconds: tried.seconds, ...why };
}

/** Shows at each check how it went here, and takes out what is not true any more. */
export const showTimes = (project: string, memory: Memory, given: Given) => {
  if (!readNow(project).plan.hasChecks) return;
  change(project, ({ checks }) =>
    checks.map((check) => asTried(check, memory.triedOf(check, given))),
  );
};
