// Works out which of the pending changes need each other, and which can be built at the same time.
//
// A session reads all of them and gives a reason for each need. This file checks the answer, and adds
// what the owner wrote into the table "Build order" of docs/PRODUCT.md. A need counts when one of both
// names it. So a mistake costs time, and does not build a change on something that is not there.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { git } from './checks.mjs';
import { HOME, limits } from './config.mjs';

export const PLAN = join(HOME, 'plan.json');
const CHANGES = 'openspec/changes';

export const pendingChanges = () =>
  readdirSync(CHANGES).filter((name) => existsSync(join(CHANGES, name, 'proposal.md')));

/** Finished means archived. The folder of an archived change begins with its date. */
export function finishedChanges() {
  const folder = join(CHANGES, 'archive');
  return existsSync(folder)
    ? readdirSync(folder).map((name) => name.replace(/^\d{4}-\d\d-\d\d-/, ''))
    : [];
}

/** What the owner wrote into the table of docs/PRODUCT.md: number, change, what it adds, needs. */
export function documentedNeeds(text) {
  const rows = [
    ...text.matchAll(/^\|\s*(\d+)\s*\|\s*`([a-z0-9-]+)`\s*\|.*\|\s*([\d,\s]*?)\s*\|\s*$/gm),
  ];
  const names = new Map(rows.map(([, number, name]) => [number, name]));
  return new Map(
    rows.map(([, , name, needs]) => [
      name,
      needs
        .split(',')
        .map((n) => names.get(n.trim()))
        .filter(Boolean),
    ]),
  );
}

/** What is wrong with the answer of the session, as sentences for its next try. */
export function wrongWith(answer, pending, finished) {
  const wrong = [];
  const given = answer.changes.map((c) => c.name);
  for (const name of pending) if (!given.includes(name)) wrong.push(`${name} is missing.`);
  for (const name of new Set(given)) {
    if (!pending.includes(name)) wrong.push(`${name} is not a pending change.`);
    if (given.filter((n) => n === name).length > 1) wrong.push(`${name} is there twice.`);
  }
  for (const { name, needs } of answer.changes)
    for (const need of needs) {
      if (need.change === name) wrong.push(`${name} cannot need itself.`);
      else if (!pending.includes(need.change) && !finished.includes(need.change))
        wrong.push(`${name} needs ${need.change}, which does not exist.`);
    }
  return wrong;
}

/** A circle of changes that wait for each other, or nothing. */
export function circle(changes) {
  const done = new Set();
  const visit = (name, way) => {
    if (way.includes(name)) return [...way.slice(way.indexOf(name)), name];
    if (done.has(name)) return null;
    for (const need of changes.find((c) => c.name === name)?.needs ?? []) {
      const found = visit(need.change, [...way, name]);
      if (found) return found;
    }
    done.add(name);
    return null;
  };
  for (const { name } of changes) {
    const found = visit(name, []);
    if (found) return found;
  }
  return null;
}

/** Joins what the session found with what the owner wrote. */
export function combine(answer, documented, finished) {
  return answer.changes.map((c) => {
    const written = documented.get(c.name) ?? [];
    const found = c.needs.map((n) => n.change);
    const needs = [
      ...c.needs.map((n) => ({ ...n, by: written.includes(n.change) ? 'both' : 'session' })),
      ...written
        .filter((n) => !found.includes(n))
        .map((change) => ({ change, why: 'It is in docs/PRODUCT.md.', by: 'document' })),
    ].filter((n) => !finished.includes(n.change));
    const questions = c.questions.map((q) => ({ ...q, answer: '' }));
    const { name, alone, files, simpler = '', split = '' } = c;
    return { name, needs, alone, files, simpler, split, questions };
  });
}

/** How many changes have to wait for this one, also through others. */
const waiting = (changes, name, seen = new Set()) => {
  for (const c of changes)
    if (!seen.has(c.name) && c.needs.some((n) => n.change === name)) {
      seen.add(c.name);
      waiting(changes, c.name, seen);
    }
  return seen.size;
};

/**
 * The changes that can start now, the ones that most others wait for first.
 * @param {{ done: string[], out: string[], running: string[] }} now `out` are stuck ones
 */
export function startable(changes, { done, out, running }, atOnce = limits.atOnce) {
  const isAlone = (name) => Boolean(changes.find((c) => c.name === name)?.alone);
  if (running.some(isAlone)) return [];
  const left = changes
    .filter((c) => ![...done, ...out, ...running].includes(c.name))
    .filter((c) => c.needs.every((n) => done.includes(n.change)))
    .filter((c) => c.questions.every((q) => q.answer.trim()))
    .sort((a, b) => waiting(changes, b.name) - waiting(changes, a.name));
  const start = [];
  for (const c of left) {
    if (running.length + start.length >= atOnce) break;
    // One that has to be alone waits for its turn, and nothing new starts in front of it.
    if (c.alone) return running.length || start.length ? start : [c];
    start.push(c);
  }
  return start;
}

/** The steps of the plan when each change took the same time, to show what runs side by side. */
export function steps(changes, atOnce = limits.atOnce) {
  const all = changes.map((c) => ({ ...c, questions: [] }));
  const done = [];
  const result = [];
  for (;;) {
    const next = startable(all, { done, out: [], running: [] }, atOnce).map((c) => c.name);
    if (!next.length) return result;
    result.push(next);
    done.push(...next);
  }
}

/** The state of the text of a change, to notice when somebody edits it after the plan was made. */
export const versionOf = (name) => git('rev-parse', `HEAD:${CHANGES}/${name}`);

export function readPlan() {
  if (!existsSync(PLAN))
    throw new Error('There is no plan yet. Make one with "pnpm autobuild:plan", and look at it.');
  return JSON.parse(readFileSync(PLAN, 'utf8'));
}

/** Why the plan does not fit the changes any more. Empty when it does. */
export function outOfDate(plan) {
  const pending = pendingChanges();
  return plan.changes
    .filter((c) => pending.includes(c.name) && versionOf(c.name) !== c.version)
    .map((c) => c.name);
}

/** The needs that decide. One that follows from another one is left out, so that a person can read it. */
const deciding = (changes, { needs }) => {
  const through = (name, seen = new Set()) => {
    for (const n of changes.find((c) => c.name === name)?.needs ?? [])
      if (!seen.has(n.change)) {
        seen.add(n.change);
        through(n.change, seen);
      }
    return seen;
  };
  return needs.filter((n) => !needs.some((m) => through(m.change).has(n.change)));
};

/** The plan as a text for the owner. */
export function show(plan, atOnce = limits.atOnce) {
  const { changes } = plan;
  const order = steps(changes, atOnce);
  const lines = [
    `${changes.length} changes in ${order.length} steps. Changes in the same step are built at the same time.`,
    '',
  ];
  order.forEach((names, i) => lines.push(`  ${String(i + 1).padStart(2)}. ${names.join(' + ')}`));
  const never = changes.filter((c) => !order.flat().includes(c.name));
  for (const c of never)
    lines.push(
      `  --  ${c.name} waits for ${c.needs.map((n) => n.change).join(', ')}, which is not in this plan`,
    );
  lines.push('', 'Why they wait for each other:');
  const by = {
    both: 'your document and the session',
    document: 'only your document',
    session: 'only the session',
  };
  for (const c of changes)
    for (const n of deciding(changes, c))
      lines.push(`  ${c.name} needs ${n.change} (${by[n.by]}): ${n.why}`);
  const alone = changes.filter((c) => c.alone);
  if (alone.length) lines.push('', 'Built alone:');
  for (const c of alone) lines.push(`  ${c.name}: ${c.alone}`);
  const both = order.flatMap((names) => {
    const users = Map.groupBy(
      changes.filter((c) => names.includes(c.name)).flatMap((c) => c.files.map((f) => [f, c.name])),
      ([file]) => file,
    );
    const files = [...users].filter(([, by]) => by.length > 1).map(([file]) => file);
    return files.length ? [`  ${names.join(' + ')}: ${files.join(', ')}`] : [];
  });
  if (both.length)
    lines.push('', 'Files that both will change. The script brings them together:', ...both);
  for (const [key, title] of [
    ['simpler', 'Could be simpler. The session that builds it gets this advice:'],
    ['split', 'Could be cut in two. Only you can do that:'],
  ]) {
    const some = changes.filter((c) => c[key]);
    if (some.length) lines.push('', title, ...some.map((c) => `  ${c.name}: ${c[key]}`));
  }
  const asked = changes.filter((c) => c.questions.some((q) => !q.answer.trim()));
  if (asked.length)
    lines.push('', `Questions. A change waits until its answers are in ${PLAN}, under "answer":`);
  for (const c of asked)
    for (const q of c.questions.filter((x) => !x.answer.trim()))
      lines.push(`  ${c.name}: ${q.question}\n    Recommended: ${q.recommended}`);
  return lines.join('\n');
}

/** Asks a session, checks its answer, and saves the plan. `only` limits it to some of the changes. */
export async function makePlan({ ask, only = [] }) {
  const all = pendingChanges();
  const unknown = only.filter((name) => !all.includes(name));
  if (unknown.length) throw new Error(`Not a pending change: ${unknown.join(', ')}.`);
  if (!all.length) throw new Error('No change is pending.');
  const finished = finishedChanges();
  const documented = documentedNeeds(
    existsSync('docs/PRODUCT.md') ? readFileSync('docs/PRODUCT.md', 'utf8') : '',
  );
  let wrong = [];
  for (let tries = 0; tries < 3; tries++) {
    const answer = await ask(all, wrong);
    wrong = wrongWith(answer, all, finished);
    if (wrong.length) continue;
    const changes = combine(answer, documented, finished);
    const around = circle(changes);
    if (around) {
      wrong = [
        `These wait for each other: ${around.join(' needs ')}. The needs in docs/PRODUCT.md count too.`,
      ];
      continue;
    }
    const plan = {
      changes: changes
        .filter((c) => !only.length || only.includes(c.name))
        .map((c) => ({ ...c, version: versionOf(c.name) })),
    };
    // Answers that the owner gave to the same question stay.
    const before = existsSync(PLAN) ? readPlan().changes : [];
    for (const c of plan.changes)
      for (const q of c.questions)
        q.answer =
          before.find((b) => b.name === c.name)?.questions.find((b) => b.question === q.question)
            ?.answer ?? '';
    writeFileSync(PLAN, `${JSON.stringify(plan, null, 2)}\n`);
    return plan;
  }
  throw new Error(`The session gave no usable plan in three tries:\n${wrong.join('\n')}`);
}
