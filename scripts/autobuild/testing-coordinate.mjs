// What the tests of the coordinator share: a small repository, a plan, and real programs for its changes.
import { fork } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { coordinate } from './coordinate.mjs';
import { versionOf } from './plan.mjs';
import { checks, git, good, put, read } from './testing.mjs';

const LANE = fileURLToPath(new URL('testing-lane.mjs', import.meta.url));
const TESTING = new URL('testing.mjs', import.meta.url).href;

/** Says what the stand-in for Claude does. The text can use everything of testing.mjs as `t`. */
export const behave = (text) =>
  put(
    '.autobuild/behavior.mjs',
    `import * as t from '${TESTING}';\nimport { existsSync } from 'node:fs';\nconst sleep = (ms) => new Promise((r) => setTimeout(r, ms));\n${text}`,
  );
export const events = () => read('.autobuild/events').trim().split('\n');
export const one = (name, needs = [], more = {}) => ({
  ...{ name, alone: '', files: [], questions: [], version: versionOf(name) },
  needs: needs.map((change) => ({ change, why: 'uses it', by: 'session' })),
  ...more,
});

function startLane({ name, folder, log, retry }) {
  const out = openSync(join(folder, '.autobuild/out.log'), 'a');
  const child = fork(LANE, [name, log, ...(retry ? ['--retry'] : [])], {
    cwd: folder,
    stdio: ['ignore', out, out, 'ipc'],
    windowsHide: true,
  });
  closeSync(out);
  return child;
}

export const build = (changes, more = {}) =>
  coordinate({
    plan: { changes },
    startLane,
    prepare: async () => {},
    watch: async () => () => {},
    wait: async () => {},
    session: async () => good(),
    runChecks: checks,
    look: 50,
    ...more,
  });
export const folders = () => git('worktree', 'list', '--porcelain').match(/^worktree /gm).length;
export const branches = () => git('branch', '--format=%(refname:short)').split('\n');
