import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, test } from 'node:test';
import { command } from './checks.mjs';
import { childEnv, session } from './claude.mjs';
import { newRepository, git, put, finish } from './testing.mjs';

beforeEach(newRepository);

test('a command that takes too long is ended', async () => {
  const started = Date.now();
  const { ok, out } = await command(`"${process.execPath}" -e "setInterval(()=>{},1e3)"`, {
    minutes: 0.02,
  });
  assert.equal(ok, false);
  assert.match(out, /Stopped after/);
  // Ending it needs two lists of all programs. On a busy computer that took 37 seconds once.
  assert.ok(Date.now() - started < 180_000);
});

/** Starts the real session code with a small program in the place of Claude Code. */
const pretend = (code, options = {}) => {
  put(
    'claude.cjs',
    `const say = (e) => console.log(JSON.stringify(e)); let input = ''; process.stdin.on('data', (c) => (input += c)).on('end', () => { ${code} });`,
  );
  process.env.AUTOBUILD_CLAUDE = JSON.stringify([process.execPath, 'claude.cjs']);
  const said = [];
  return session({
    name: 'n',
    prompt: 'Grüße',
    log: 'logs/x.jsonl',
    say: (t) => said.push(t),
    ...options,
  })
    .then((r) => ({ ...r, said }))
    .finally(() => delete process.env.AUTOBUILD_CLAUDE);
};

test('reads the answer, the cost and the usage window of a session', async () => {
  const r = await pretend(
    `
    say({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', resetsAt: 5 } });
    say({ type: 'assistant', message: { content: [{ type: 'text', text: input + ' ' + process.argv.includes('--resume') }] } });
    say({ type: 'result', subtype: 'success', is_error: false, session_id: 'x', result: 'ok', total_cost_usd: 3, structured_output: { a: 1 } });`,
    { resume: 'x' },
  );
  assert.deepEqual(
    [r.ok, r.sessionId, r.cost, r.data, r.window.resetsAt, r.said],
    [true, 'x', 3, { a: 1 }, 5, ['Grüße true']],
  );
});

test('an error flag counts more than the word success, and a crash has no cost', async () => {
  const limit = await pretend(
    `say({ type: 'result', subtype: 'success', is_error: true, session_id: 'x', result: 'Claude usage limit reached', total_cost_usd: 2 });`,
  );
  assert.deepEqual([limit.ok, limit.kind, limit.cost], [false, 'limit', 2]);
  const crash = await pretend('process.exit(3);');
  assert.deepEqual(
    [crash.ok, crash.kind, crash.cost, crash.why],
    [false, 'broken', null, 'exit code 3'],
  );
});

test('a silent session is ended', async () => {
  const r = await pretend('setInterval(() => {}, 1000);', { silentMinutes: 0.02, look: 200 });
  assert.equal(r.ok, false);
  assert.match(r.why, /no sign of life/);
});

test('a session gets no key, does not look nested, and cannot push to the internet', () => {
  const env = childEnv({
    PATH: 'p',
    ANTHROPIC_API_KEY: 'k',
    CLAUDECODE: '1',
    CLAUDE_CODE_ENTRYPOINT: 'cli',
  });
  assert.equal(env.PATH, 'p');
  assert.equal(env.ANTHROPIC_API_KEY ?? env.CLAUDECODE ?? env.CLAUDE_CODE_ENTRYPOINT, undefined);
  finish('a');
  const push = (to) => {
    try {
      return execFileSync('git', ['push', to, 'HEAD:refs/heads/x'], {
        env: { ...process.env, ...childEnv() },
        encoding: 'utf8',
        stdio: 'pipe',
      });
    } catch (error) {
      return error.stderr;
    }
  };
  for (const to of [
    'https://github.com/x/y.git',
    'git@github.com:x/y.git',
    'ssh://git@github.com/x/y.git',
  ])
    assert.match(push(to), /no-push-during-autobuild/, to);
  const local = mkdtempSync(join(tmpdir(), 'autobuild-bare-'));
  git('init', '--quiet', '--bare', local);
  push(local);
  assert.ok(git('--git-dir', local, 'rev-parse', 'x'));
});
