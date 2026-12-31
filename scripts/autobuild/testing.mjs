// A small temporary repository and a stand-in for Claude, for the tests of the build script.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { honest } from './checks.mjs';
import { kindOf } from './claude.mjs';
import { makeCopy, removeCopy } from './copy.mjs';
import { runLane } from './lane.mjs';
import { writeReport } from './report.mjs';

export const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
export const put = (path, text) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};
export const read = (path) => readFileSync(path, 'utf8');
export const TASKS =
  '## 1. Work\n\n- [ ] 1.1 Do it, and verify it with a test\n\n## Workflow follow-up\n\n- The owner looks at it.\n';
export const RULE = 'This repository will become public. Never write a name into it.';
export const PACKAGE = { scripts: { specs: 'x', 'autobuild:stop': 'y' } };
export const MINUTE = 60_000;

export function newRepository() {
  console.log = () => {};
  process.chdir(mkdtempSync(join(tmpdir(), 'autobuild-')));
  git('init', '--quiet', '-b', 'master');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.com');
  git('config', 'core.autocrlf', 'false');
  put('.gitignore', '.autobuild/\n');
  put('.autobuild/private-names.txt', '# One on each line\nSecretproject\n');
  put('docs/PRODUCT.md', 'Product\n');
  put('CLAUDE.md', `# Rules\n\n${RULE}\n`);
  put('package.json', JSON.stringify(PACKAGE));
  for (const name of ['a', 'b', 'c']) {
    put(`openspec/changes/${name}/tasks.md`, TASKS);
    put(`openspec/changes/${name}/proposal.md`, `## What Changes\n\n- Adds ${name}.\n`);
    put(
      `openspec/changes/${name}/specs/${name}/spec.md`,
      `### Requirement: It works\n#### Scenario: Good ${name}\n`,
    );
  }
  git('add', '-A');
  git('commit', '--quiet', '-m', 'start');
}

/** The folder of the change "a", on its own branch. */
export function newLane() {
  newRepository();
  git('switch', '--quiet', '-c', 'build/a');
}

export const finish = (name) => {
  put(`openspec/changes/${name}/tasks.md`, TASKS.replace('[ ]', '[x]'));
  put(
    `openspec/changes/${name}/evidence.md`,
    '## Different from the plan\n\n- A list and no grid.\n\n## Decisions\n\n- Blue.\n\n## Checked live\n\n- Used it.\n\n## Needs the owner\n\n- None\n',
  );
  put(`src/${name}.txt`, 'built\n');
};
export const good = (data = null, more = {}) => ({
  ...{ ok: true, sessionId: 's', text: '', data, cost: 1, why: '', kind: '', window: null },
  ...more,
});
export const bad = (why, more = {}) => ({
  ...good(),
  ok: false,
  cost: null,
  why,
  kind: kindOf(why),
  ...more,
});
/** A review that names the scenario of the change and has an answer for every earlier problem. */
export const verdict = (call, name, problems = [], still = []) =>
  good({
    summary: 'ok',
    whatIRan: 'opened it',
    scenarios: [{ scenario: `Good ${name}`, howChecked: 'ran it' }],
    earlier: [...call.prompt.matchAll(/^- (P\d+) /gm)].map(([, id]) => ({
      id,
      fixed: !still.includes(id),
      howChecked: 'ran it',
    })),
    problems,
  });
export const problem = (severity, title = 'Wrong total') => ({
  severity,
  title,
  where: 'It works',
  howToSeeIt: 'Run it',
});

/** The titles of the first round, in which three sessions review at the same time. */
export const FIRST = ['review-1-promises', 'review-1-use', 'review-1-harm'];
/** The small repository has no packages to install. */
export const realCopy = {
  make: (name) => makeCopy(name, { prepare: async () => {} }),
  remove: removeCopy,
};

/** Most tests are not about the copies, and are quicker without them. */
const noCopy = { make: async () => ({ folder: process.cwd(), why: '' }), remove: async () => true };

/** Archives without OpenSpec, because the small repository has none. */
export const archive = async (name) => {
  mkdirSync('openspec/changes/archive', { recursive: true });
  renameSync(`openspec/changes/${name}`, `openspec/changes/archive/2030-01-01-${name}`);
};
export const checks = async (name, base) => ({
  report: honest(name, base).join('\n'),
  notChecked: [],
});

/** Builds the change "a" with a stand-in that answers with the given function and writes down every call. */
export const setup = (answer, options = {}) => {
  const calls = [];
  const waits = [];
  return {
    calls,
    waits,
    titles: () => calls.map((c) => c.title),
    go: (extra = {}) =>
      runLane({
        name: 'a',
        wait: async (ms) => void waits.push(ms),
        archive,
        copy: noCopy,
        runChecks: checks,
        session: async (call) => {
          const [, name, title] = /autobuild (\S+): (.+)/.exec(call.name);
          const seen = { name, title, call, ...call };
          calls.push({ ...call, name, title });
          return (
            (await answer({
              ...seen,
              name,
              count: calls.filter((c) => c.name === name && c.title === title).length,
            })) ?? good()
          );
        },
        ...options,
        ...extra,
      }),
  };
};
export const normal = ({ name, title, call }) =>
  title.startsWith('review') ? verdict(call, name) : finish(name);
export const states = (state) =>
  Object.fromEntries(Object.entries(state.changes).map(([k, v]) => [k, v.status]));
export const oneReport = (state) => {
  writeReport(state);
  return read('.autobuild/REPORT.md');
};
