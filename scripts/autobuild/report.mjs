import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOME } from './config.mjs';

export const REPORT = join(HOME, 'REPORT.md');

/** The points under one heading of a Markdown file, without the heading. */
export function section(text, title) {
  const lines = text.replace(/\r/g, '').split('\n');
  const at = lines.findIndex((l) => l.trim().toLowerCase() === `## ${title}`.toLowerCase());
  if (at === -1) return '';
  const end = lines.findIndex((l, i) => i > at && l.startsWith('## '));
  const body = lines
    .slice(at + 1, end === -1 ? undefined : end)
    .join('\n')
    .trim();
  return /\w/.test(body) && !/^[-*]?\s*(none|nothing)\b[^\n]*$/i.test(body) ? body : '';
}

export const readOr = (path, other = '') => (existsSync(path) ? readFileSync(path, 'utf8') : other);

export const time = (ms) => {
  const minutes = Math.round(ms / 60_000);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

export const cost = (s) => Object.values(s?.costs ?? {}).reduce((sum, c) => sum + c, 0);

/** Where the time of a change went, in the order in which it is spent. */
export const spentOn = ({ spent } = {}) =>
  ['building', 'checks', 'reviews', 'repairs']
    .filter((what) => spent?.[what] >= 60_000)
    .map((what) => `${what} ${time(spent[what])}`)
    .join(', ');

export const word = {
  done: 'finished',
  stuck: 'stuck',
  waiting: 'waits for another change',
  asks: 'waits for your answer',
  owner: 'waits for a task that only you can do',
  building: 'in progress',
  pending: 'not started',
};

/** What happened to a problem. The script sets this, and not the session. */
export const problemState = {
  open: 'Small problems, left on the list',
  worked: 'Worked on, and not reviewed again',
  fixed: 'Fixed, and seen by a later review',
};

/** Writes the page the owner reads first. */
export function writeReport(state) {
  // Changes of an earlier plan come first, because they were built before.
  const changes = [...new Set([...Object.keys(state.changes), ...(state.order ?? [])])]
    .sort((a, b) => (state.order ?? []).indexOf(a) - (state.order ?? []).indexOf(b))
    .map((name) => ({ name }));
  const of = (name) => state.changes[name] ?? { status: 'pending' };
  const having = (status) => changes.filter((c) => of(c.name).status === status);
  const part = (title, body) => (body ? `\n**${title}**\n\n${body}\n` : '');
  const list = (items) => items.map((i) => `- ${i}`).join('\n');
  const finished = having('done');
  const stuck = having('stuck');
  const waits = having('owner').map(({ name }) => `### ${name}\n\n${of(name).why}`);
  const now = [list([state.needs, state.alarm].filter(Boolean)), ...waits].filter(Boolean);
  const problems = (s, kind) => {
    const some = (s.problems ?? []).filter((p) => p.state === kind);
    if (!some.length) return '';
    if (kind === 'fixed')
      return `\n${some.length} problems of earlier reviews were fixed, and a later review saw it.\n`;
    return part(
      problemState[kind],
      some.map((p) => `- ${p.severity}: ${p.title}\n  How to see it: ${p.howToSeeIt}`).join('\n'),
    );
  };
  const needs = finished.filter((c) => of(c.name).forYou || of(c.name).notChecked?.length);

  const text = `# Report of the build

${finished.length} of ${changes.length} changes are finished${stuck.length ? `, and ${stuck.length} stuck` : ''}.

A change is finished when every task is ticked, every scenario has a test, all checks passed outside the session that built it, and three sessions that did not build it reviewed it at the same time. Every serious problem was repaired and reviewed again. Smaller ones that were not worked on are listed below, and you decide about them.

| Change | State | Time | Reviews | Cost at API prices |
|---|---|---|---|---|
${changes
  .map(({ name }) => {
    const s = of(name);
    return `| ${name} | ${word[s.status]} | ${s.ended ? time(s.ended - s.started) : ''} | ${s.reviews ?? ''} | ${s.costs ? `$${cost(s).toFixed(0)}` : ''} |`;
  })
  .join('\n')}

The cost is what Claude Code reports. With a subscription it is a measure and not a bill.
${now.length ? `\n## Needs you now\n\n${now.join('\n\n')}\n` : ''}${
    stuck.length
      ? `\n## Stuck\n\n${stuck
          .map(
            ({ name }) =>
              `### ${name}\n\n${of(name).why}\n\nIts work is kept on the branch \`${of(name).kept}\`. "pnpm autobuild:start --retry" lets a new session go on with it.\n`,
          )
          .join('\n')}`
      : ''
  }
## Left for you

${
  needs
    .map(({ name }) => {
      const s = of(name);
      return `### ${name}\n\n${s.forYou}\n${part('Not checked', s.notChecked?.length ? list(s.notChecked) : '')}`;
    })
    .join('\n') || 'Nothing yet.\n'
}
## What was built

${
  finished
    .map(({ name }) => {
      const s = of(name);
      const renewed = s.renewed ? `\nA new session took over after review ${s.renewed}.\n` : '';
      const hours = spentOn(s) ? `\nTime: ${spentOn(s)}.\n` : '';
      return `### ${name}\n\n${s.summary}\n${hours}${part('Different from the plan', s.different)}${part('Decisions made without you', s.decisions)}${renewed}${problems(s, 'open')}${problems(s, 'worked')}${problems(s, 'fixed')}${part('What the last reviewer did', s.live)}`;
    })
    .join('\n') || 'Nothing yet.\n'
}`;
  writeFileSync(REPORT, `${text.trim()}\n`);
}
