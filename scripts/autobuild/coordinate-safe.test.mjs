import assert from 'node:assert/strict';
import { mkdirSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { beforeEach, test } from 'node:test';
import { laneFolder } from './coordinate.mjs';
import { newRepository, git, put, read, states } from './testing.mjs';
import { behave, build, folders, one } from './testing-coordinate.mjs';

beforeEach(newRepository);

test('stops everything when Docker went down', async () => {
  behave('export const answer = () => sleep(300);');
  const state = await build([one('a'), one('c')], {
    watch: async (alarm) => (setTimeout(alarm, 200), () => {}),
  });
  assert.match(state.end, /Docker went down/);
  assert.deepEqual(states(state), { a: 'building', c: 'building' });
});

test('does not start when a change was edited after the plan, or a branch is not its own', async () => {
  behave('');
  const plan = [one('a')];
  put('openspec/changes/a/proposal.md', 'Something else');
  git('commit', '--quiet', '-am', 'edit');
  await assert.rejects(build(plan), /edited after the plan was made: a/);
  git('branch', 'build/a');
  await assert.rejects(build([one('a')]), /build\/a exists already/);
});

test('removing the folder of a change follows no link out of it', async () => {
  const outside = resolve('..', `${process.cwd().split(/[\\/]/).at(-1)}-outside`);
  put(join(outside, 'precious.txt'), 'still here');
  put('.gitignore', '.autobuild/\nnode_modules/\n');
  git('commit', '--quiet', '-am', 'ignore');
  behave('');
  const state = await build([one('a')], {
    // The packages of pnpm are links of this kind on Windows.
    prepare: async (folder) => {
      mkdirSync(join(folder, 'node_modules'), { recursive: true });
      symlinkSync(outside, join(folder, 'node_modules/linked'), 'junction');
    },
  });
  assert.equal(state.changes.a.status, 'done');
  assert.equal(read(join(outside, 'precious.txt')), 'still here');
  assert.equal(folders(), 1, `${laneFolder('a')} is gone`);
});
