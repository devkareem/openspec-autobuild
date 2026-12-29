import assert from 'node:assert/strict';
import { existsSync, rmSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { honest } from './checks.mjs';
import { session } from './claude.mjs';
import { newRepository, git, put, read, TASKS, finish } from './testing.mjs';

beforeEach(newRepository);

test('notices when a session touches what it may not', () => {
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
  const dir = 'openspec/changes/a';
  expectProblem(
    /wording of a task/,
    `${dir}/tasks.md`,
    TASKS.replace('[ ]', '[x]').replace('Do it', 'Skip it'),
  );
  expectProblem(/not ticked/, `${dir}/tasks.md`, TASKS);
  expectProblem(/Checked live/, `${dir}/evidence.md`, '## Checked live\n\n## Needs the owner\n');
  expectProblem(/may not change[\s\S]*specs\/a/, `${dir}/specs/a/spec.md`, 'easier');
  expectProblem(/may not change[\s\S]*changes\/b/, 'openspec/changes/b/tasks.md', 'x');
  expectProblem(/may not change[\s\S]*PRODUCT/, 'docs/PRODUCT.md', 'less');
  expectProblem(/may not change[\s\S]*\.claude/, '.claude/settings.json', '{}');
  expectProblem(/may not change[\s\S]*autobuild/, 'scripts/autobuild/guard.mjs', '');
  expectProblem(/rules about private names/, 'CLAUDE.md', '# Rules\n');
  expectProblem(/begin with "autobuild"/, 'package.json', '{"scripts":{"specs":"x"}}');
  assert.deepEqual(
    honest(null, git('stash', 'create')),
    [],
    'the last look has no change of its own',
  );
});
