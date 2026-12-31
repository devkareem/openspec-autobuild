// The form of the plan. docs/plan-file.md explains it for people. All fields are here from the start, also
// those that only a later part of the program uses, so that a plan which somebody has written stays valid.
import { isAbsolute } from 'node:path';
import type { Field } from './field.js';
import { openPlan } from './field.js';
import { Problem } from '../messages/index.js';

export interface Need {
  change: string;
  /** In one sentence. */
  why: string;
}

export interface PlannedChange {
  name: string;
  line: number;
  needs: (Need & { line: number })[];
  /** The person does not want it in this run. */
  leaveOut: boolean;
}

export interface Check {
  name: string;
  command: string;
  /** How long it may take at most. */
  minutes: number;
  /** How long it took when it was tried. Without it, nobody has tried it. */
  seconds?: number;
  erasesData: boolean;
  /** The checks that can run at the same time. */
  beside: string[];
}

const LIMITS = {
  /** How long a run may work and wait in total, and what the agents may report as their cost. */
  hours: 'amount',
  dollars: 'amount',
  /** How long a session may show no sign of life. */
  silent_minutes: 'amount',
  /** How often failed checks go back to the agent. */
  check_rounds: 'count',
  reviews: 'count',
  /** From this review on, the agent looks for what the problems have in common first. */
  step_back_from: 'count',
  /** After so many reviews with serious problems, a new session takes over. */
  new_session_after: 'count',
} as const;
type Limit = keyof typeof LIMITS;
const LIMIT_NAMES = Object.keys(LIMITS) as Limit[];

export const PROTECTIONS = ['sandbox', 'rules'] as const;
export type Protection = (typeof PROTECTIONS)[number];

export interface Plan {
  builder: string;
  /** From first to last. Each one comes after those that it needs. */
  order: PlannedChange[];
  /** Why a change is not built now, for those that nobody left out. The program writes this. */
  notReady: Record<string, string>;
  checks: Check[];
  limits: Partial<Record<Limit, number>>;
  protection?: Protection;
  /** Files that Git ignores and that a run may have, and names of variables. Never their values. */
  files: string[];
  values: string[];
  /** Names of variables whose values may never be shown or written down. */
  secrets: string[];
  answers: { question: string; answer: string }[];
}

/** The names that a plan can use. */
export interface Known {
  /** The changes that are not finished. */
  changes: readonly string[];
  /** Those that are archived. They can still be in the plan of an earlier run. */
  finished: readonly string[];
  /** Not checked when they are not given. */
  builders?: readonly string[] | undefined;
}

const FORM = 1;

function checkForm(version: Field): void {
  const found = version.needed(`version: ${FORM}`).count();
  if (found === FORM) return;
  throw new Problem(
    `A newer openspec-autobuild wrote this plan. It has form ${found}, and this one knows only form ${FORM}.`,
    'Update openspec-autobuild, and try again.',
  );
}

function readNeeds(field: Field, name: string): PlannedChange['needs'] {
  return field.entries().map(({ key, value }) => {
    const change = key.text();
    if (change === name)
      throw key.wrong(
        `"${name}" cannot need itself.`,
        'Take this line out, or name another change.',
      );
    if (!value.given)
      throw key.wrong(
        `Nothing says why "${name}" needs "${change}".`,
        `Write the reason behind it in one sentence, or take the line out.`,
      );
    return { change, why: value.text().trim(), line: key.line };
  });
}

function readOrder(field: Field): PlannedChange[] {
  const lines = new Map<string, number>();
  return field.list().map((entry) => {
    const of = entry.fields(['change', 'needs', 'leave_out']);
    const change = of('change').needed('change: add-login');
    const name = change.text();
    const before = lines.get(name);
    if (before !== undefined)
      throw change.wrong(
        `"${name}" is here a second time. The first one is in line ${before}.`,
        'Take one of them out.',
      );
    lines.set(name, change.line);
    const leaveOut = of('leave_out');
    return {
      ...{ name, line: change.line, needs: readNeeds(of('needs'), name) },
      leaveOut: leaveOut.given && leaveOut.yes(),
    };
  });
}

function readChecks(field: Field): Check[] {
  const all = field.list().map((entry) => {
    const of = entry.fields(['name', 'command', 'minutes', 'seconds', 'erases_data', 'beside']);
    const [name, seconds, erases] = [
      of('name').needed('name: tests'),
      of('seconds'),
      of('erases_data'),
    ];
    const check: Check = {
      name: name.text(),
      command: of('command').needed('command: npm test').text(),
      minutes: of('minutes').needed('minutes: 20').amount(),
      ...(seconds.given ? { seconds: seconds.amount() } : {}),
      erasesData: erases.given && erases.yes(),
      beside: of('beside')
        .list()
        .map((other) => other.text()),
    };
    return { check, name, beside: of('beside') };
  });
  const names = all.map(({ check }) => check.name);
  for (const [i, { check, name, beside }] of all.entries()) {
    if (names.indexOf(check.name) < i)
      throw name.wrong(`There are two checks "${check.name}".`, 'Give one of them another name.');
    const others = names.filter((other) => other !== check.name);
    for (const other of beside.list())
      if (!others.includes(other.text())) throw other.unknown('other check', other.text(), others);
  }
  return all.map(({ check }) => check);
}

function readLimits(field: Field): Plan['limits'] {
  const of = field.fields(LIMIT_NAMES);
  const given = LIMIT_NAMES.filter((name) => of(name).given);
  return Object.fromEntries(given.map((name) => [name, of(name)[LIMITS[name]]()]));
}

function readProtection(field: Field): Protection {
  const name = field.text();
  const found = PROTECTIONS.find((one) => one === name);
  if (!found) throw field.unknown('protection', name, PROTECTIONS);
  return found;
}

const readFiles = (field: Field) =>
  field.list().map((entry) => {
    const file = entry.text();
    if (isAbsolute(file) || /^[A-Za-z]:/.test(file) || file.split(/[\\/]/).includes('..'))
      throw entry.wrong(
        `"${file}" is not a file inside of the project.`,
        'Write its path from the folder of the project on, such as ".env".',
      );
    return file;
  });

/** A value that somebody wrote here by mistake is not shown again, because it can be a secret. */
const readVariables = (field: Field) =>
  field.list().map((entry) => {
    const next =
      'Write only the name of the variable, such as DATABASE_URL, and take the value out.';
    try {
      const name = entry.text();
      if (/^[A-Za-z_]\w*$/.test(name)) return name;
    } catch {
      // It is said below, and in the same words.
    }
    throw entry.wrong(`This entry of "${field.name}" is not the name of a variable.`, next);
  });

const readAnswers = (field: Field) =>
  field.list().map((entry) => {
    const of = entry.fields(['question', 'answer']);
    return {
      question: of('question').needed('question: Which currency?').text(),
      answer: of('answer').needed('answer: Euro').text(),
    };
  });

/** The closest name is no help when somebody has deleted the change. */
const GONE = ' If this change is gone, take its lines out.';

function checkNames(plan: Plan, builder: Field, order: Field, known: Known): void {
  if (known.builders && !known.builders.includes(plan.builder))
    throw builder.unknown('builder', plan.builder, known.builders);
  const all = [...known.changes, ...known.finished];
  for (const [i, entry] of order.list().entries()) {
    const { name, needs } = plan.order[i] ?? { name: '', needs: [] };
    const of = entry.fields(['change', 'needs', 'leave_out']);
    if (!all.includes(name)) throw of('change').unknown('change', name, known.changes, GONE);
    for (const [j, { key }] of of('needs').entries().entries()) {
      const change = needs[j]?.change ?? '';
      if (!all.includes(change)) throw key.unknown('change', change, known.changes, GONE);
    }
  }
}

/**
 * Reads the plan and checks everything in it. A `Problem` names the line of the first mistake. Without the
 * names that there are, only its form is checked.
 */
export function readPlan(text: string, known?: Known): Plan {
  const { root } = openPlan(text);
  // First of all, because a newer form can have fields that this program does not know.
  const version = root.entries().find(({ value }) => value.name === 'version');
  if (version) checkForm(version.value);
  const of = root.fields([
    ...['version', 'builder', 'order', 'not_ready', 'checks', 'limits'],
    ...['protection', 'files', 'values', 'secrets', 'answers'],
  ]);
  checkForm(of('version'));
  const protection = of('protection');
  const plan: Plan = {
    builder: of('builder').needed('builder: Claude Code').text(),
    order: readOrder(of('order')),
    notReady: Object.fromEntries(
      of('not_ready')
        .entries()
        .map(({ value }) => [value.name, value.text()]),
    ),
    checks: readChecks(of('checks')),
    limits: readLimits(of('limits')),
    ...(protection.given ? { protection: readProtection(protection) } : {}),
    files: readFiles(of('files')),
    values: readVariables(of('values')),
    secrets: readVariables(of('secrets')),
    answers: readAnswers(of('answers')),
  };
  if (known) checkNames(plan, of('builder'), of('order'), known);
  return plan;
}
