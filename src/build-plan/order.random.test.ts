// Random lives of a plan. Changes come, get finished and break, a person edits the file, and a session says
// what it likes. Whatever happens, no change comes before one that it needs, and every line of the person stays.
import { describe, expect, it } from 'vitest';
import { random } from '../../test/random.js';
import { Problem } from '../messages/index.js';
import { checkOrder } from './check.js';
import { checkCanBeEdited } from './edit.js';
import { readPlan, type Need, type Plan } from './file.js';
import { grow, type Facts } from './grow.js';
import { circleIn } from './order.js';

type Random = ReturnType<typeof random>;

const NAMES = Array.from({ length: 14 }, (_, i) => `change-${i + 10}`);

/** Some needs between these changes. Without `circles`, each one only needs those that are before it here. */
function someNeeds(r: Random, names: readonly string[], who: string, circles: boolean) {
  const found = new Map<string, Need[]>();
  names.forEach((name, i) => {
    const others = names.filter((other, j) => other !== name && (circles || j < i));
    const needs = others.filter(() => r.whole(names.length) === 0);
    const why = (change: string) => `${who}: ${name} uses ${change}. #${r.whole(1000)}`;
    found.set(
      name,
      needs.map((change) => ({ change, why: why(change) })),
    );
  });
  return found;
}

const entryOf = (name: string) => new RegExp(`^ *- +(\\{ *)?change: ${name}\\b`);

/** Notes and values that a library would write in another way. */
const LINES = [
  (n: number) => `# (note ${n})`,
  (n: number) => `  # (note ${n})`,
  (n: number) => `      #(note ${n})  and   more`,
  (n: number) => `  - {question: "Number  ${n}?",   answer: 0${n}}`,
];

/** One thing that a person does in the file. */
function edit(r: Random, text: string, count: number): string {
  const lines = text.split('\n');
  const entries = lines.flatMap((line, i) => (/^ *- +(\{ *)?change: /.test(line) ? [i] : []));
  const needs = lines.flatMap((line, i) => (/^ {6}change-\d+: /.test(line) ? [i] : []));
  const at = entries.length ? r.pick(entries) : -1;
  const answers = lines.indexOf('answers:');
  switch (r.whole(7)) {
    case 0:
      // A note between any two lines of the file. Those in the texts of answers are not in here.
      lines.splice(1 + r.whole(lines.length - 1), 0, r.pick(LINES.slice(0, 3))(count));
      break;
    case 1:
      if (at >= 0) lines[at] = `${lines[at] ?? ''}   # (note ${count})`;
      break;
    case 2: {
      // One line of a need, and the word above it when it was the only one.
      if (needs.length === 0) break;
      const line = r.pick(needs);
      const isOnly = lines[line - 1]?.endsWith('needs:') && !needs.includes(line + 1);
      lines.splice(isOnly ? line - 1 : line, isOnly ? 2 : 1);
      break;
    }
    case 3:
      if (at >= 0 && !lines[at + 1]?.includes('leave_out') && !lines[at]?.includes('{'))
        lines.splice(at + 1, 0, '    leave_out:   true');
      break;
    case 4:
      return text.replace(/reviews: .*/, `reviews:   ${1 + r.whole(9)}   # (note ${count})`);
    case 5: {
      // A whole entry in one line, as somebody writes it who likes that.
      const line = lines[at] ?? '';
      if (at >= 0 && /change-\d+$/.test(line) && !lines[at + 1]?.startsWith('    '))
        lines[at] = `${line.replace('change:', '{ change:')} }`;
      break;
    }
    default:
      if (answers < 0) lines.push('answers:', LINES[3]?.(count) ?? '', '');
      else lines.splice(answers + 1, 0, LINES[3]?.(count) ?? '');
  }
  return lines.join('\n');
}

/** Nobody saves a file that says nothing any more. The program would only name the mistake. */
function edited(r: Random, text: string, count: number): string {
  const next = edit(r, text, count);
  try {
    readPlan(next);
    checkCanBeEdited(next);
    return next;
  } catch (error) {
    if (error instanceof Problem) return text;
    throw error;
  }
}

/** A person does what the message of the program says, to the letter. */
function follow(r: Random, text: string, advice: string): string {
  const lines = text.split('\n');
  const [, name = '', other = ''] = /^Move "(\S+)" behind "(\S+)"/.exec(advice) ?? [];
  if (name) {
    const lastOf = (start: number) => {
      const indent = lines[start]?.search(/\S/) ?? 0;
      let end = start;
      for (let i = start + 1; i < lines.length; i++) {
        const line = lines[i] ?? '';
        if (!line.trim() || /^\s*#/.test(line)) continue;
        if (line.search(/\S/) <= indent) break;
        end = i;
      }
      return end;
    };
    const from = lines.findIndex((line) => entryOf(name).test(line));
    const block = lines.splice(from, lastOf(from) - from + 1);
    lines.splice(lastOf(lines.findIndex((line) => entryOf(other).test(line))) + 1, 0, ...block);
    return lines.join('\n');
  }
  // One of these needs is wrong, and nobody knows which one.
  const at = r.pick([...advice.matchAll(/line (\d+)/g)].map(([, line]) => Number(line) - 1));
  const line = lines[at] ?? '';
  // Between "{" and "}" there are several in one line, and the person takes out all of them.
  if (line.includes('needs: {')) lines[at] = line.replace(/,? *needs: \{.*?"\}/, '');
  else lines.splice(at, 1);
  return lines.join('\n');
}

/** Follows every message until there is none any more. */
function repaired(r: Random, before: string, changes: string[], specs: Facts['fromSpecs']) {
  let text = before;
  let fromSpecs = specs;
  for (let tries = 0; tries < 100; tries++)
    try {
      checkOrder(readPlan(text), changes, fromSpecs);
      return { text, fromSpecs };
    } catch (error) {
      if (!(error instanceof Problem)) throw error;
      if (error.next.includes('Change the specs')) fromSpecs = new Map();
      else text = follow(r, text, error.next);
    }
  throw new Error(`Following the messages does not end:\n${text}`);
}

/** Everything that one needs, also through others. */
function through(needs: ReadonlyMap<string, readonly Need[]>, name: string): Set<string> {
  const seen = new Set<string>();
  const look = (one: string) => {
    for (const { change } of needs.get(one) ?? [])
      if (!seen.has(change)) {
        seen.add(change);
        look(change);
      }
  };
  look(name);
  return seen;
}

/** The lines that the person can have written. The others are in the list that the program makes anew. */
const ownLines = (text: string) =>
  text.split('\n').filter((line) => line.trim() && !/^ {2}change-\d+: |^not_ready:/.test(line));

function checkText(before: string, after: string, news: string[]): void {
  const [old, now] = [ownLines(before), ownLines(after)];
  // Only the program itself puts something behind the last sign of a line, and only between "{" and "}".
  const isStill = (line: string) => {
    const start = line.replace(/\}+ *(#.*)?$/, '').trimEnd();
    return line.includes('{')
      ? (one: string) => one.startsWith(start)
      : (one: string) => one === line;
  };
  let at = 0;
  for (const line of old) {
    if (line.startsWith('# Not built now')) continue;
    // In the same order too, when nothing was moved.
    const from = news.some((one) => one.includes('moved behind')) ? 0 : at;
    const found = now.findIndex((one, i) => i >= from && isStill(line)(one));
    expect(found, `this line is gone or stands elsewhere: ${line}`).toBeGreaterThanOrEqual(0);
    at = found + 1;
  }
}

/** Gives back if the person is asked something now. */
function checkPlan(before: Plan | undefined, text: string, facts: Facts): boolean {
  const plan = readPlan(text);
  const all = plan.order.map(({ name }) => name);
  const names = all.filter((name) => facts.changes.includes(name));
  expect(names.toSorted()).toEqual(facts.changes.toSorted());
  expect(all).toEqual([...new Set(all)]);
  // What is finished stays in the file.
  const old = (before?.order ?? []).map(({ name }) => name);
  expect(old.filter((name) => !all.includes(name))).toEqual([]);
  const has = (name: string, change: string) =>
    plan.order.find((one) => one.name === name)?.needs.some((need) => need.change === change);

  // What the specs say is always there.
  for (const [name, needs] of facts.fromSpecs)
    for (const { change } of needs) expect(has(name, change)).toBe(true);
  // What a person has taken out between two changes that were there does not come back.
  for (const [name, needs] of facts.proposed)
    for (const { change } of needs) {
      const [one, other] = [name, change].map((x) => before?.order.find((c) => c.name === x));
      const had = one?.needs.some((need) => need.change === change);
      const isFixed = facts.fromSpecs.get(name)?.some((need) => need.change === change);
      if (one && other && !had && !isFixed) expect(has(name, change)).toBe(false);
    }

  // The order of the person stays, unless the specs stand against it.
  const given = new Map(
    facts.changes.map((name) => {
      const all = before?.order.find((one) => one.name === name)?.needs ?? [];
      const own = all.filter(({ change }) => facts.changes.includes(change));
      return [name, [...own, ...(facts.fromSpecs.get(name) ?? [])]];
    }),
  );
  const left = old.filter((name) => names.includes(name));
  const isPossible = left.every(
    (name, i) => !left.slice(i + 1).some((later) => through(given, name).has(later)),
  );
  if (isPossible) expect(names.filter((name) => left.includes(name))).toEqual(left);

  // A need of something that is finished is met.
  const isLeft = ({ change }: Need) => names.includes(change);
  const needs = new Map(
    plan.order
      .filter(({ name }) => names.includes(name))
      .map((one) => [one.name, one.needs.filter(isLeft)]),
  );
  const wrong = names.flatMap((name, i) =>
    (needs.get(name) ?? []).filter(({ change }) => names.indexOf(change) > i),
  );
  const isCircle = circleIn(names, needs) !== undefined;
  let isAsked = false;
  try {
    checkOrder(plan, facts.changes, facts.fromSpecs);
  } catch (error) {
    if (!(error instanceof Problem)) throw error;
    isAsked = true;
  }
  // No change comes before one that it needs, or the person is asked. Only a session can bring that about.
  expect(isAsked).toBe(wrong.length > 0);
  if (isAsked && !isCircle) expect([...facts.proposed.values()].flat()).not.toEqual([]);

  // Whatever cannot be built, and whatever waits for that, is apart. Nothing else is.
  if (!isAsked) {
    const leftOut = plan.order.filter(({ leaveOut }) => leaveOut).map(({ name }) => name);
    const isOut = (name: string) => leftOut.includes(name) || facts.notReady.has(name);
    const apart = names.filter(
      (name) => !leftOut.includes(name) && (isOut(name) || [...through(needs, name)].some(isOut)),
    );
    expect(Object.keys(plan.notReady).toSorted()).toEqual(apart.toSorted());
  }
  return isAsked;
}

const STEPS = 12;

function live(seed: number): void {
  const r = random(seed);
  let text: string | undefined;
  let changes: string[] = [];
  let finished = 0;
  let notes = 0;
  const circles = r.whole(4) === 0;
  for (let step = 0; step < STEPS; step++) {
    // New ones are the youngest. Finished ones never come back.
    const more = NAMES.slice(changes.length + finished).slice(0, r.whole(4));
    changes = [...changes, ...more];
    if (text !== undefined && changes.length > 1 && r.whole(4) === 0) {
      const gone = r.pick(changes);
      changes = changes.filter((name) => name !== gone);
      finished++;
    }
    const shuffled = () => changes.toSorted(() => r.next() - 0.5);
    const [ordered, mixed] = [shuffled(), r.whole(3) ? changes : shuffled()];
    const facts: Facts = {
      changes,
      notReady: new Map(
        changes.filter(() => r.whole(6) === 0).map((name) => [name, `It is empty: #${r.whole(3)}`]),
      ),
      // An older change can also need a younger one.
      fromSpecs: someNeeds(r, mixed, 'specs', circles && r.whole(5) === 0),
      proposed: someNeeds(r, ordered, 'session', circles),
      builder: 'Codex',
    };
    if (text !== undefined) {
      const right = repaired(r, text, changes, facts.fromSpecs);
      ({ text } = right);
      facts.fromSpecs = right.fromSpecs;
    }
    const before = text === undefined ? undefined : readPlan(text);
    const grown = grow(text, facts);
    try {
      if (text !== undefined) checkText(text, grown.text, grown.news);
      const isAsked = checkPlan(before, grown.text, facts);
      if (before) {
        const { limits, answers } = readPlan(grown.text);
        expect({ limits, answers }).toEqual({ limits: before.limits, answers: before.answers });
      }
      // Looking once more changes nothing.
      const nothing = { text: grown.text, news: [] };
      if (!isAsked) expect(grow(grown.text, { ...facts, proposed: new Map() })).toEqual(nothing);
    } catch (error) {
      const both = `${text ?? 'no file'}\n--- became ---\n${grown.text}`;
      throw new Error(`seed ${seed}, step ${step}\n${both}`, { cause: error });
    }
    ({ text } = grown);
    for (let edits = r.whole(5); edits > 0; edits--) text = edited(r, text, notes++);
  }
}

/** For longer runs by hand: how many, and where to begin. */
const COUNT = Number(process.env.LIVES ?? 15);
const FIRST = Number(process.env.SEED ?? Math.floor(Math.random() * 1e9));

describe('No change ever comes before one that it needs', () => {
  it('whatever a session says and a person edits, in random order', () => {
    for (let i = 0; i < COUNT; i++) live(FIRST + i);
  });
});
