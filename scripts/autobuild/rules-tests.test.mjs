import assert from 'node:assert/strict';
import { existsSync, rmSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { honest } from './checks.mjs';
import { newRepository, git, put, read, finish } from './testing.mjs';

beforeEach(newRepository);

test('notices tests that are skipped or repeat themselves', () => {
  const base = git('rev-parse', 'HEAD');
  finish('a');
  assert.deepEqual(honest('a', base), []);
  const expectProblem = (pattern, path, text) => {
    const old = existsSync(path) ? read(path) : null;
    put(path, text);
    assert.match(honest('a', base).join('\n'), pattern);
    if (old === null) rmSync(path);
    else put(path, old);
    assert.deepEqual(honest('a', base), []);
  };
  const fine = (path, text) => {
    put(path, text);
    assert.deepEqual(honest('a', base), []);
    rmSync(path);
  };
  expectProblem(/skipped or runs alone/, 'src/a.test.ts', "it.skip('x', () => {});\n");
  expectProblem(
    /skipped or runs alone/,
    'src/a.test.ts',
    "describe.concurrent.only('x', () => {});\n",
  );
  expectProblem(/because of the system/, 'src/a.test.ts', "it.skipIf(slow)('x', () => {});\n");
  expectProblem(/hides a failure/, 'src/a.test.ts', "it('x', { retry: 2 }, () => {});\n");
  expectProblem(/hides a failure/, 'vitest.config.ts', 'export default { test: { retry: 3 } };\n');
  fine(
    'src/a.test.ts',
    "it.skipIf(process.platform === 'win32')('x', () => {});\nit('y', () => {});\n",
  );
  fine('src/again.ts', 'export const options = { retry: 3 };\n');
});
