import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { newRepository, git, oneReport, read, states } from './testing.mjs';
import { behave, branches, build, events, folders, one } from './testing-coordinate.mjs';

beforeEach(newRepository);

test('builds what does not need each other at the same time, and the rest after it', async () => {
  // Each of the two waits until the other one has begun. One after another, this would never end.
  behave(`
    export const answer = async ({ name, title, log }) => {
      const other = { a: 'c', c: 'a' }[name];
      const main = ${JSON.stringify(process.cwd().replaceAll('\\', '/'))};
      for (let i = 0; other && title === 'build' && !t.read(main + '/.autobuild/events').includes('begin ' + other); i++) {
        if (i > 200) throw new Error('the other one never began');
        await sleep(50);
      }
    };`);
  const state = await build([one('a'), one('b', ['a']), one('c')]);
  assert.deepEqual(states(state), { a: 'done', b: 'done', c: 'done' });
  assert.match(state.end, /All 3 changes are finished/);
  const seen = events();
  assert.ok(seen.indexOf('begin b build') > seen.indexOf('end a review-1-harm'));

  assert.equal(git('rev-parse', '--abbrev-ref', 'HEAD'), 'build/pending');
  assert.equal(git('status', '--porcelain'), '');
  for (const name of ['a', 'b', 'c']) assert.equal(read(`src/${name}.txt`), 'built\n');
  assert.equal(readdirSync('openspec/changes/archive').length, 3);
  // The folders and branches of the changes are gone, and their logs are kept.
  assert.equal(folders(), 1);
  assert.deepEqual(branches(), ['build/pending', 'master']);
  assert.ok(existsSync('.autobuild/logs/a'));
  assert.match(read('.autobuild/run.log'), /\[a\] is in build\/pending now[\s\S]*THE END/);
  assert.match(oneReport(state), /3 of 3 changes are finished/);
});
