import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { beforeEach, test } from 'node:test';
import {
  FIRST,
  git,
  newLane,
  normal,
  oneReport,
  problem,
  put,
  read,
  realCopy,
  setup,
  verdict,
} from './testing.mjs';

beforeEach(newLane);

test('serious problems are fixed and reviewed again, together with the small ones of that review', async () => {
  const it = setup((c) => {
    if (c.title === 'review-1-use') return verdict(c.call, c.name, [problem('must')]);
    if (c.title === 'review-1-harm') return verdict(c.call, c.name, [problem('could', 'Ugly')]);
    return normal(c);
  });
  const state = await it.go();
  assert.deepEqual(it.titles(), ['build', ...FIRST, 'fix-review-1', 'review-2']);
  assert.match(it.calls[4].prompt, /P1 must: Wrong total[\s\S]*P2 could: Ugly/);
  assert.match(it.calls[5].prompt, /P1 must: Wrong total[\s\S]*P2 could: Ugly/);
  assert.match(it.calls[5].prompt, new RegExp(`"git diff ${state.changes.a.base}" shows`));
  const built = git('log', '--format=%H %s').match(/^(\w+) a: build$/m)[1];
  assert.match(it.calls[5].prompt, new RegExp(`New since then is what "git diff ${built} HEAD" shows`));
  assert.deepEqual(
    state.changes.a.problems.map((p) => `${p.id} ${p.state}`),
    ['P1 fixed', 'P2 fixed'],
  );
});

test('small problems of a review without a serious one stay on the list, without another round', async () => {
  const it = setup((c) => {
    if (c.title === 'review-1-use') return verdict(c.call, c.name, [problem('must')]);
    if (c.title === 'review-2')
      return verdict(c.call, c.name, [problem('should', 'Slow'), problem('could', 'Ugly')]);
    return normal(c);
  });
  const state = await it.go();
  assert.equal(state.changes.a.status, 'done');
  assert.deepEqual(it.titles(), ['build', ...FIRST, 'fix-review-1', 'review-2']);
  assert.match(
    oneReport(state),
    /left on the list[\s\S]*should: Slow[\s\S]*could: Ugly[\s\S]*1 problems of earlier reviews were fixed/,
  );
  assert.match(read('.autobuild/run.log'), /with 2 small problems on the list/);
});

test('a problem that a later review still sees stays open', async () => {
  const it = setup((c) => {
    if (c.title === 'review-1-use') return verdict(c.call, c.name, [problem('must')]);
    if (c.title === 'review-2') return verdict(c.call, c.name, [], ['P1']);
    return normal(c);
  });
  assert.equal((await it.go()).changes.a.status, 'done');
  assert.deepEqual(it.titles(), [
    'build',
    ...FIRST,
    'fix-review-1',
    'review-2',
    'fix-review-2',
    'review-3',
  ]);
});

test('a review that leaves something out is asked once more', async () => {
  const it = setup((c) => {
    if (c.title !== 'review-1-promises') return normal(c);
    const lazy = verdict(c.call, c.name);
    lazy.data.scenarios = [];
    return { ...lazy, sessionId: 'reviewer' };
  });
  await it.go({ copy: realCopy });
  assert.deepEqual(it.titles(), ['build', ...FIRST, 'review-1-promises-rest']);
  assert.match(it.calls[4].prompt, /It works > Good a/);
  assert.equal(it.calls[4].resume, 'reviewer');
  assert.equal(it.calls[4].cwd, it.calls[1].cwd, 'it goes on in the same copy');
});

test('a reviewer is told what the script could not check', async () => {
  const it = setup(normal);
  const runChecks = async () => ({ report: '', notChecked: ['Linux: Docker is not running'] });
  await it.go({ runChecks });
  for (const c of it.calls.slice(1))
    assert.match(c.prompt, /Not checked before this review: Linux: Docker is not running/);
});

test('a problem without steps cannot stop a change', async () => {
  const it = setup((c) =>
    c.title === 'review-1-harm'
      ? verdict(c.call, c.name, [{ ...problem('must'), howToSeeIt: ' ' }])
      : normal(c),
  );
  await it.go();
  assert.deepEqual(it.titles(), ['build', ...FIRST]);
});

test('three sessions review at the same time, each with its own part and its own copy', async () => {
  let inside = 0;
  let most = 0;
  const copies = [];
  const it = setup(async (c) => {
    if (!c.title.startsWith('review')) return normal(c);
    most = Math.max(most, ++inside);
    copies.push(c.cwd);
    assert.notEqual(resolve(c.cwd), process.cwd());
    assert.equal(readFileSync(join(c.cwd, 'src/a.txt'), 'utf8'), 'built\n');
    assert.ok(existsSync(join(c.cwd, '.autobuild/private-names.txt')));
    assert.equal(git('-C', c.cwd, 'remote'), '');
    assert.equal(git('-C', c.cwd, 'status', '--porcelain'), '');
    // What a reviewer does in its copy cannot reach the work.
    put(join(c.cwd, 'src/a.txt'), 'broken on purpose');
    git('-C', c.cwd, 'branch', 'left-by-a-reviewer');
    // One after another, this would wait for good.
    for (let i = 0; inside < 3 && most < 3; i++) {
      if (i > 200) throw new Error('the others never began');
      await new Promise((r) => setTimeout(r, 50));
    }
    return normal(c);
  });
  const state = await it.go({ copy: realCopy });
  assert.equal(most, 3);
  assert.equal(new Set(copies).size, 3);
  assert.deepEqual(copies.filter((folder) => existsSync(folder)), [], 'the copies are gone');
  assert.equal(read('src/a.txt'), 'built\n');
  assert.equal(git('branch', '--list', 'left-by-a-reviewer'), '');
  assert.equal(existsSync('.autobuild/left-by-review-a-1.patch'), false);
  const parts = it.calls.slice(1, 4).map((c) => /Your part is [^.:]+/.exec(c.prompt)[0]);
  assert.equal(new Set(parts).size, 3);
  assert.match(state.changes.a.live, /promises: opened it[\s\S]*real use: opened it[\s\S]*damage/);
});
