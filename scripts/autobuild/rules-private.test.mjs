import assert from 'node:assert/strict';
import { existsSync, rmSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { honest } from './checks.mjs';
import { newRepository, git, put, read, finish } from './testing.mjs';

beforeEach(newRepository);

test('notices private names, mail addresses and secrets', () => {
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
  expectProblem(/Private names[\s\S]*src\/x\.ts:1:/, 'src/x.ts', "const a = 'my SECRETproject';\n");
  expectProblem(/the name of src\/secretproject\.ts/, 'src/secretproject.ts', '\n');
  expectProblem(/looks like a secret/, 'src/key.ts', `const k = '${'sk-ant-'}abc123';\n`);
  expectProblem(/mail address/, 'src/mail.ts', `const m = 'somebody@${'company'}.com';\n`);
  expectProblem(/brought together/, 'src/m.ts', `${'<'.repeat(7)} HEAD\n`);
  fine(
    'src/mail.ts',
    "'test@example.com', 'git@github.com:x/y.git', 'pnpm@10.26.2', 'actions/checkout@v4'\n",
  );
});

test('a public word may have a private name inside of it', () => {
  const base = git('rev-parse', 'HEAD');
  finish('a');
  const list = read('.autobuild/private-names.txt');
  put('LICENSE', 'Copyright (c) 2026 mySecretprojectAccount\n');
  assert.match(honest('a', base).join('\n'), /Private names[\s\S]*LICENSE:1:/);
  put('.autobuild/private-names.txt', `${list}public: mysecretprojectaccount\n`);
  assert.deepEqual(honest('a', base), []);
  // The private name itself is still found, also next to the public word and in the name of a file.
  put('LICENSE', 'mySecretprojectAccount and Secretproject\n');
  assert.match(honest('a', base).join('\n'), /Private names[\s\S]*LICENSE:1:/);
  put('LICENSE', 'mySecretprojectAccount\n');
  put('src/secretproject.ts', '\n');
  assert.match(honest('a', base).join('\n'), /the name of src\/secretproject\.ts/);
});
