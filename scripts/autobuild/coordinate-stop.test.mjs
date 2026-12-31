import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { newRepository, git, read, states } from './testing.mjs';
import { behave, build, events, folders, one } from './testing-coordinate.mjs';

beforeEach(newRepository);

const stopWhen = (text) => `
  import { writeFileSync } from 'node:fs';
  const main = ${JSON.stringify(process.cwd().replaceAll('\\', '/'))};
  const stop = () => writeFileSync(main + '/.autobuild/STOP', '');
  ${text}`;

test('stops all changes after their step, and goes on later without doing it again', async () => {
  behave(
    stopWhen(
      `export const answer = async (c) => { if (c.name === 'c') stop(); await sleep(300); };`,
    ),
  );
  const state = await build([one('a'), one('c')]);
  assert.match(state.end, /Stopped, as asked/);
  assert.deepEqual(states(state), { a: 'building', c: 'building' });
  assert.equal(folders(), 3, 'the work stays in the folders');
  behave('');
  assert.deepEqual(states(await build([one('a'), one('c')])), { a: 'done', c: 'done' });
  assert.equal(events().filter((e) => e === 'begin a build').length, 1);
  assert.equal(events().filter((e) => e === 'begin c build').length, 1);
});

test('goes on after a crash in the middle of bringing a change in, and keeps its turn', async () => {
  // "c" waits for the crash, so that "a" has the first turn on a busy computer too.
  behave(`
    import { writeFileSync } from 'node:fs';
    const crashed = ${JSON.stringify(`${process.cwd().replaceAll('\\', '/')}/.autobuild/crashed`)};
    export const beforeCommit = (name) => {
      if (name === 'a') { writeFileSync(crashed, ''); process.exit(9); }
    };
    export const answer = async (c) => {
      while (c.name === 'c' && !existsSync(crashed)) await sleep(20);
    };`);
  await assert.rejects(
    build([one('a'), one('c')]),
    /The program that builds a ended with an error/,
  );
  const between = JSON.parse(read('.autobuild/state.json'));
  assert.equal(between.turn, 'a');
  assert.match(between.end, /ended with an error/);
  behave('');
  const state = await build([one('a'), one('c')]);
  assert.deepEqual(states(state), { a: 'done', c: 'done' });
  assert.equal(state.turn, '');
  assert.equal(git('status', '--porcelain'), '');
  const log = read('.autobuild/run.log');
  assert.ok(log.indexOf('[a] is in build/pending') < log.indexOf('[c] is in build/pending'));
});
