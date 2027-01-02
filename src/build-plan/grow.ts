// Adds to the plan what is new. It belongs to the person, so nothing is ever taken out of it that they wrote.
import { Problem } from '../messages/index.js';
import { addEntry, addNeeds, moveEntry, setNotReady } from './edit.js';
import { AGAIN, PLAN } from './field.js';
import { readPlan, type Need, type Plan } from './file.js';
import { place, reaches, type Needs } from './order.js';

/** What the program knows about the project now. */
export interface Facts {
  /** The changes that are not finished, in the order in which they were created. */
  changes: readonly string[];
  /** Why a change cannot be built as it is. */
  notReady: ReadonlyMap<string, string>;
  /** What the specs say. This counts, whatever a session or the file says. */
  fromSpecs: Needs;
  /** What a session says. It is a proposal for changes that are new in the plan, and for nothing else. */
  proposed: Needs;
  /** For a new plan. */
  builder: string;
}

export interface Grown {
  text: string;
  /** What is different, one line each. */
  news: string[];
}

const START = `# The plan of openspec-autobuild for this project. It belongs to you: change what you want, and start
# "openspec-autobuild plan" again. Your order, your values and your comments stay.
# docs/plan-file.md of openspec-autobuild explains every field. Never write a password or a key in here.
version: 1

# The coding agent that does the work: Claude Code or Codex.
builder: Claude Code

# Built from top to bottom. "needs" says why a change has to come after another one. Move a change to
# build it earlier or later, or write "leave_out: true" below it when you do not want it in this run.
order:

# The commands that prove the work, such as your tests. The program finds them and tries each one once, in a
# copy of your last commit. At one that fails already, write "repair_first: true" or "leave_out: true". One
# that erases data needs your yes, and "plan" says how to give it.
checks:

# Without "hours" and "dollars", a run has no limit for its time and its cost.
limits:
  check_rounds: 5
  reviews: 8
  step_back_from: 3
  new_session_after: 5
`;

const inQuotes = (names: readonly string[]) => names.map((name) => `"${name}"`).join(', ');

/** The needs that a new plan has to have, apart from those that are in the file already. */
function newNeeds(plan: Plan, fresh: readonly string[], facts: Facts) {
  const { changes, fromSpecs, proposed } = facts;
  const added = new Map<string, Need[]>();
  const news: string[] = [];
  const add = (name: string, need: Need) => {
    const there = plan.order.find((one) => one.name === name)?.needs ?? [];
    const all = added.get(name) ?? [];
    if (![...there, ...all].some(({ change }) => change === need.change))
      added.set(name, [...all, need]);
  };
  const isHere = (name: string, { change }: Need) =>
    changes.includes(name) && changes.includes(change);
  for (const [name, needs] of proposed)
    for (const need of needs.filter((one) => isHere(name, one))) {
      // Between two changes that were in the plan before, the person has decided already.
      if (!fresh.includes(name) && !fresh.includes(need.change)) continue;
      if (reaches(fromSpecs, need.change, name))
        news.push(
          `Not taken in: "${name}" was said to need "${need.change}", but the specs say that it is the other way around.`,
        );
      else add(name, need);
    }
  for (const [name, needs] of fromSpecs)
    for (const need of needs.filter((one) => isHere(name, one))) add(name, need);
  return { added, news };
}

/** Those that cannot be built as they are, and those that wait for one that is not built. */
function waiting(
  order: readonly string[],
  needs: Needs,
  leftOut: ReadonlySet<string>,
  notReady: Facts['notReady'],
): Map<string, string> {
  const reasons = new Map<string, string>();
  for (const name of order) {
    if (leftOut.has(name)) continue;
    const before = (needs.get(name) ?? []).filter(
      ({ change }) => leftOut.has(change) || reasons.has(change),
    );
    const own = notReady.get(name);
    if (own !== undefined) reasons.set(name, own);
    else if (before.length)
      reasons.set(name, `It waits for ${before.map(({ change }) => change).join(' and ')}.`);
  }
  return reasons;
}

/** What a plan means, without the lines in which something stands. */
const meaningOf = (plan: Plan) =>
  JSON.stringify({
    ...plan,
    checks: plan.checks.map((check) => Object.entries(check).sort(([a], [b]) => (a < b ? -1 : 1))),
    order: plan.order.map(({ name, needs, leaveOut }) => [
      name,
      leaveOut,
      needs.map(({ change, why }) => [change, why]),
    ]),
    notReady: Object.entries(plan.notReady).sort(([a], [b]) => (a < b ? -1 : 1)),
  });

/** The plan with everything that is new. Every other line of its text stays as it is, to the letter. */
export function grow(before: string | undefined, facts: Facts): Grown {
  const start = before ?? START.replace('builder: Claude Code', `builder: ${facts.builder}`);
  const plan = readPlan(start);
  const isLeft = (name: string) => facts.changes.includes(name);
  const all = plan.order.map(({ name }) => name);
  // What is finished stays in the file, and matters no more.
  const there = all.filter(isLeft);
  const fresh = facts.changes.filter((name) => !all.includes(name));

  const { added, news } = newNeeds(plan, fresh, facts);
  const given: Needs = new Map(
    plan.order.map(({ name, needs }) => [name, needs.filter(({ change }) => isLeft(change))]),
  );
  const { fromSpecs, proposed } = facts;
  const order = place({
    ...{ there, fresh, fromSpecs, given },
    // Only what is taken in counts.
    proposed: new Map([...proposed.keys()].map((name) => [name, added.get(name) ?? []])),
  });
  const needs = new Map(
    order.map((name) => [name, [...(given.get(name) ?? []), ...(added.get(name) ?? [])]]),
  );
  const leftOut = new Set(plan.order.filter(({ leaveOut }) => leaveOut).map(({ name }) => name));
  const reasons = waiting(order, needs, leftOut, facts.notReady);

  const whole = start.endsWith('\n') ? start : `${start}${start.includes('\r\n') ? '\r\n' : '\n'}`;
  let text = whole;
  const now = [...all];
  const old = order.filter((name) => there.includes(name));
  const moved: string[] = [];
  for (const [i, name] of old.entries()) {
    const other = old[i - 1];
    if (other === undefined || now.indexOf(name) > now.indexOf(other)) continue;
    text = moveEntry(text, name, other);
    moved.push(`"${name}" moved behind "${other}", because the specs want it there.`);
    now.splice(now.indexOf(name), 1);
    now.splice(now.indexOf(other) + 1, 0, name);
  }
  for (const [i, name] of order.entries()) {
    const more = added.get(name) ?? [];
    if (there.includes(name)) {
      text = addNeeds(text, name, more);
      continue;
    }
    const above = order.slice(i).find((other) => there.includes(other));
    text = addEntry(text, name, more, above);
    now.splice(above === undefined ? now.length : now.indexOf(above), 0, name);
  }
  text = setNotReady(text, reasons);

  if (fresh.length && before !== undefined)
    news.unshift(`New in the plan: ${inQuotes(order.filter((name) => fresh.includes(name)))}.`);
  for (const name of there)
    for (const { change, why } of added.get(name) ?? [])
      news.push(`"${name}" needs "${change}" now. ${why}`);
  news.push(...moved);

  // Whoever writes this file can use forms of YAML that nobody has thought of here. So what came out has to say
  // exactly what it should, and otherwise nothing is written.
  const wanted: Plan = {
    ...plan,
    order: now.map((name) => {
      const one = plan.order.find((other) => other.name === name);
      return {
        ...{ name, line: 0, leaveOut: one?.leaveOut ?? false },
        needs: [...(one?.needs ?? []), ...(added.get(name) ?? []).map((n) => ({ ...n, line: 0 }))],
      };
    }),
    notReady: Object.fromEntries(reasons),
  };
  if (!says(text, wanted))
    throw new Problem(
      `The file ${PLAN} is written in a way in which this program cannot add to it.`,
      `Write each change and each need on a line of its own, as docs/plan-file.md shows it, and ${AGAIN}.`,
    );
  return { text: text === whole ? start : text, news };
}

/** If the text says exactly this. */
export function says(text: string, wanted: Plan): boolean {
  try {
    return meaningOf(readPlan(text)) === meaningOf(wanted);
  } catch (error) {
    if (error instanceof Problem) return false;
    throw error;
  }
}
