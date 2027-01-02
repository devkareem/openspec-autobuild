// Brings the checks of a plan up to date: a session finds them, and each one is tried once before the plan can be
// approved. The person decides about those that fail already or erase data, and their answers are in the file.
import { mkdirSync } from 'node:fs';
import { alone } from '../agent-sessions/index.js';
import { Problem } from '../messages/index.js';
import { checkPlanCanBeSaved } from './disk.js';
import { hasField } from './edit.js';
import { AGAIN } from './field.js';
import type { Check } from './file.js';
import { change, fill, readNow, showTimes } from './fill.js';
import { asCheck, findChecks, forgetChecks, judgeChecks } from './find-checks.js';
import { folderFor, Memory } from './known.js';
import type { Asking } from './talk.js';
import { isLeft, nextOf, tidyUp, tryAll, type Trying } from './try.js';
import { givenTo } from './values.js';

/** With the mark that it erases data, also when only the list of known commands says so. */
const marked = (check: Check, memory: Memory): Check =>
  check.erasesData || !memory.erases(check) ? check : { ...check, erasesData: true };

/** Lets a session find the checks. */
async function find(settings: Asking, memory: Memory): Promise<void> {
  const { project } = settings;
  const found = await findChecks({ ...settings, code: memory.code });
  for (const check of found) memory.noteLook(check, check.erases);
  // The person can have written some themselves meanwhile. Then theirs count, and the next start looks at them.
  change(project, ({ hasChecks, checks }) =>
    hasChecks ? checks : found.map((one) => marked(asCheck(one), memory)),
  );
  forgetChecks(project);
}

/** Lets a session look at those that are in the plan, and adds what the person does not say about them. */
async function judge(settings: Asking, memory: Memory, given: readonly Check[]): Promise<void> {
  const { project } = settings;
  const judged = await judgeChecks(
    { ...settings, code: memory.code },
    given.map((check) => ({ ...check, before: memory.saidBefore(check) })),
  );
  for (const [i, check] of given.entries()) memory.noteLook(check, judged[i]?.erases ?? null);
  change(project, ({ checks }, text) =>
    checks.map((check, i) => {
      const answer = judged[given.findIndex(({ command }) => command === check.command)];
      if (!answer) return check;
      const { proves, tests, prepares, erases } = answer;
      const isOpen = (field: string) => !hasField(text, i, field);
      const more: Check = {
        ...check,
        ...(isOpen('proves') ? { proves } : {}),
        ...(isOpen('tests') ? { tests } : {}),
        ...(isOpen('prepares') ? { prepares } : {}),
        ...(isOpen('erases_data') && erases !== null ? { erasesData: true, erases } : {}),
      };
      return isOpen('erases_data') ? marked(more, memory) : more;
    }),
  );
  forgetChecks(project);
}

/**
 * Finds the checks when there are none in the plan, looks at those about which nobody knows what they do now, and
 * tries what was not tried yet. False when nothing of this was needed, and that is quick and costs nothing.
 */
export async function bringChecks(settings: Trying): Promise<boolean> {
  const { project } = settings;
  const { text, plan } = readNow(project);
  const memory = await Memory.of(project);
  const given = givenTo(project, plan);
  const fresh = plan.checks.filter((check) => memory.standingOf(check, given).is === 'new');
  const isKnown = plan.hasChecks && fresh.length === 0;
  if (isKnown && !nextOf(plan, memory, given, new Set()) && !isLeft(project)) {
    showTimes(project, memory, given);
    return false;
  }
  // All of this takes time and can cost something. So it is found out before if the results can be written down.
  checkPlanCanBeSaved(project);
  fill(text, plan.hasChecks ? plan.checks.map((one) => ({ ...one, failed: 'Yes' })) : []);
  const busy = new Problem(
    'Another program looks for the checks of this project or tries them now.',
    `Wait until it is done, and ${AGAIN}.`,
  );
  const folder = folderFor(project);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  return alone(folder, busy, async () => {
    await tidyUp(settings);
    if (!plan.hasChecks) await find(settings, memory);
    else if (fresh.length) await judge(settings, memory, fresh);
    await tryAll(settings);
    showTimes(project, await Memory.of(project), givenTo(project, readNow(project).plan));
    return true;
  });
}
