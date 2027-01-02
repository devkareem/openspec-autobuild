// What the person has to know and to decide about the checks of a plan.
import type { Check, Plan } from './file.js';
import { Memory, type Standing } from './known.js';
import { missingFor } from './try.js';
import { givenTo } from './values.js';

/** What the person has to decide about a check before they can approve the plan. */
export interface CheckQuestion {
  /** Missing when nobody has looked for the checks yet. */
  check?: string;
  command?: string;
  message: string;
  next: string;
  /** The last lines that it printed, and the file with all of them. */
  output?: string[];
  log?: string;
}

const LEAVE_OUT = 'To do without it, write "leave_out: true" at it.';

/** `missing` is another check that prepares the copy and does not work yet. */
function questionAbout(
  check: Check,
  standing: Standing,
  missing: Check | undefined,
): Omit<CheckQuestion, 'check' | 'command'> | undefined {
  switch (standing.is) {
    case 'left out':
    case 'passed':
      return undefined;
    case 'new':
      return {
        message:
          'This command is new, or your last commit is. So nobody has looked yet if it erases data.',
        next: `Look at the plan with "openspec-autobuild plan". That tries it too. ${LEAVE_OUT}`,
      };
    case 'open': {
      const { erases, isNamed, code } = standing;
      const isOther = check.mayErase !== undefined;
      const first = isNamed ? '' : 'Find out which data that is before you agree. ';
      return {
        message: `It ERASES DATA, so it was not run: ${erases}`,
        next: `${isOther ? `"may_erase: ${check.mayErase ?? ''}" stands there already, but it is not the yes to exactly this. ` : ''}${first}If it may erase this now and in every run, write "may_erase: ${code}" at it. ${LEAVE_OUT}`,
      };
    }
    case 'not tried':
      if (!check.try) return undefined;
      return missing && missing !== check
        ? {
            message: `It was not tried yet, because "${missing.name}" has to work first.`,
            next: `Decide about "${missing.name}" first. To plan without trying this one, write "try: false" at it. ${LEAVE_OUT}`,
          }
        : {
            message: 'It was not tried yet with your project as it is now.',
            next: `Look at the plan with "openspec-autobuild plan". That tries it. ${LEAVE_OUT}`,
          };
    case 'failed': {
      if (check.repairFirst || !check.try) return undefined;
      const { failed = '', output, log } = standing.tried;
      const longer = failed.includes('did not end')
        ? ' If it only needs longer, write more "minutes", or "try: false" to plan without trying it.'
        : '';
      return {
        message: `It FAILS already, before anything was built. ${failed}`,
        next: `Repair it, commit that, and it is tried again.${longer} To let the run repair it before the first change, write "repair_first: true" at it. ${LEAVE_OUT}`,
        ...{ output, log },
      };
    }
  }
}

/** What is still open about the checks. Without an answer to all of it, nobody can approve the plan. */
export async function openQuestions(project: string, plan: Plan): Promise<CheckQuestion[]> {
  if (!plan.hasChecks)
    return [
      {
        message: 'Nobody has looked for the commands yet that check this project.',
        next: 'Look at the plan with "openspec-autobuild plan". That finds them and tries them.',
      },
    ];
  if (plan.checks.every(({ leaveOut }) => leaveOut)) return [];
  const memory = await Memory.of(project);
  const given = givenTo(project, plan);
  const missing = missingFor(plan, memory, given);
  return plan.checks.flatMap((check) => {
    const question = questionAbout(check, memory.standingOf(check, given), missing);
    const command = given.hide(check.command);
    return question ? [{ check: check.name, command, ...question }] : [];
  });
}

/** The checks as they are shown: with every mark that they erase data, whatever the file says. */
export async function withMarks(project: string, plan: Plan): Promise<Check[]> {
  const memory = await Memory.of(project);
  const given = givenTo(project, plan);
  return plan.checks.map((check) => {
    const erases = memory.erasedBy(check, given);
    const command = given.hide(check.command);
    return { ...check, command, ...(erases === undefined ? {} : { erasesData: true, erases }) };
  });
}

const NO_TESTS =
  'No command tests this project, so nothing can be proven by tests. Proposal: make a way to test the first step. Plan it with OpenSpec as a change of its own, such as "add-tests", and move it to the top of "order".';
const TESTS_LEFT_OUT =
  'You have left out every command that tests this project, so nothing can be proven by tests.';

/** What nobody will know after a run with these checks, one sentence each. */
export function notProven(checks: readonly Check[]): string[] {
  const out = checks.filter(({ leaveOut }) => leaveOut);
  const tests = checks.filter(({ tests }) => tests);
  return [
    ...out.map(
      ({ name, command, proves = `What "${command}" checks.` }) =>
        `Not proven, because "${name}" is left out: ${proves}`,
    ),
    ...(tests.length === 0 ? [NO_TESTS] : []),
    ...(tests.length && tests.every(({ leaveOut }) => leaveOut) ? [TESTS_LEFT_OUT] : []),
  ];
}
