import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { beforeEach, test } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { command } from './checks.mjs';
import { settings } from './claude.mjs';
import { watchDocker, wentDown } from './docker.mjs';
import { labelOf } from './linux.mjs';
import { whyNot } from './end.mjs';
import { refusal } from './guard.mjs';
import { family, programs, stopFamily } from './processes.mjs';
import { newRepository } from './testing.mjs';

beforeEach(newRepository);

test('tells a Docker that went down from containers that come and go', async () => {
  const map = (...list) => new Map(list);
  const before = map(['db', '1'], ['web', '1'], ['loop', '1']);
  assert.equal(wentDown(before, map(['db', '1'], ['web', '2'], ['loop', '9'])), false);
  assert.equal(wentDown(before, map(['db', '2'], ['web', '2'], ['loop', '2'])), true);
  assert.equal(wentDown(before, null), true);
  assert.equal(wentDown(null, before), false, 'Docker was not running at the start');
  assert.equal(wentDown(map(), null), false);

  const answers = [before, null, before, null, null, null];
  let alarms = 0;
  const end = await watchDocker(() => (alarms += 1), {
    look: async () => answers.shift() ?? null,
    every: 5,
  });
  for (let i = 0; i < 200 && answers.length > 1; i++) await pause(5);
  assert.equal(alarms, 0, 'one answer that is missing is no alarm');
  for (let i = 0; i < 200 && !alarms; i++) await pause(5);
  end();
  assert.equal(alarms, 1);
});

test('refuses what ends other programs, and nothing else', () => {
  const refused = [
    'timeout 110 pnpm exec vitest',
    'cd src && timeout 5m pnpm check',
    '(timeout 110 pnpm check > a.log 2>&1; tail a.log) &',
    'A=1 timeout -k 5 60 node x.mjs',
    'for i in 1 2; do timeout "$T" node x.mjs; done',
    'echo hi\n  timeout 20 node x.mjs',
    'bash -c "timeout 9 node x.mjs"',
    '/usr/bin/timeout --signal=KILL 9 node x.mjs',
    'kill 123',
    'node x.mjs & P=$!; sleep 2; kill $P',
    "trap 'kill $P' EXIT",
    'pkill -f node',
    'taskkill //PID 123 //T //F',
    'cd x && taskkill /IM node.exe',
    'docker stop web',
    'docker rm -f $(docker ps -q)',
    'cd x; docker compose down',
    'docker system prune -f',
    'docker run --name x node:22 sh',
    'bash -c "docker restart web"',
    'wsl --shutdown',
    'pnpm autobuild:stop --now',
    'node scripts/autobuild/autobuild.mjs run',
  ];
  const allowed = [
    'pnpm exec vitest run --testTimeout 5000',
    'curl --max-time 5 --connect-timeout 2 https://docs.github.com',
    'grep -rn timeout 5.txt',
    'rg "timeout: 5" src',
    'rg "docker stop" docs',
    'cat kill.md skill 5',
    'docker ps --format "{{.Names}}"',
    'docker logs mine',
    'docker --version',
    'docker run --rm node:22 node -v',
    'docker run -i --memory 1g --rm node:22 node -v',
    'pnpm autobuild:linux pnpm check',
    'pnpm autobuild:scenarios add-project-scan',
    'node scripts/autobuild/end.mjs 123',
    'wsl --list',
  ];
  for (const line of refused) assert.match(refusal(line), /blocked|Only the owner/, line);
  for (const line of allowed) assert.equal(refusal(line), '', line);
  assert.match(refusal('Get-Process node | Stop-Process', 'PowerShell'), /blocked/);
  assert.match(refusal('Stop-Process -Id 5', 'PowerShell'), /blocked/);
  assert.match(refusal('kill 5', 'PowerShell'), /blocked/);
  assert.equal(refusal('Get-Process node', 'PowerShell'), '');
});

test('the guard answers Claude Code with exit code 2', async () => {
  const guard = settings.hooks.PreToolUse[0].hooks[0].command;
  const ask = (tool, line) =>
    new Promise((resolve) => {
      const child = spawn(guard, { shell: true });
      let why = '';
      child.stderr.on('data', (c) => (why += c));
      child.on('close', (code) => resolve({ code, why }));
      child.stdin.end(JSON.stringify({ tool_name: tool, tool_input: { command: line } }));
    });
  assert.equal((await ask('Bash', 'pnpm check')).code, 0);
  const no = await ask('Bash', 'kill 1');
  assert.equal(no.code, 2);
  assert.match(no.why, /blocked/);
});

test('a stranger with the number of a parent is not its child', () => {
  const p = (pid, parent, started) => ({ pid, parent, started, name: `${pid}`, command: '' });
  const old = p(50, 10, 100);
  const all = [p(10, 1, 500), p(11, 10, 501), p(12, 11, 502), old, p(51, 50, 503), p(60, 1, 1)];
  assert.deepEqual(
    family(all, 10).map((x) => x.pid),
    [10, 11, 12],
  );
  assert.deepEqual(family(all, 99), []);
});

test('only programs of this run may be ended by a session', () => {
  const p = (pid, parent, command = '') => ({
    pid,
    parent,
    started: pid,
    name: 'node.exe',
    command,
  });
  const all = [
    p(10, 1),
    p(11, 10),
    p(12, 11),
    p(13, 12),
    p(70, 1),
    p(80, 2, 'node C:\\Work\\build\\src\\x.js'),
    p(81, 2, 'node C:/work/build-other/x.js'),
  ];
  const about = { run: 10, self: 13, folder: 'C:\\work\\build' };
  assert.equal(whyNot([...all, p(14, 11)], 14, about), '');
  assert.equal(whyNot(all, 80, about), '');
  assert.match(whyNot(all, 70, about), /it stays/);
  assert.match(whyNot(all, 81, about), /it stays/);
  assert.match(whyNot(all, 11, about), /that you are in/);
  assert.match(whyNot(all, 10, about), /that you are in/);
  assert.match(whyNot(all, 5, about), /No program/);
});

test('ends a real program with its children, and leaves its neighbor alone', async () => {
  const child =
    "require('child_process').spawn(process.execPath,['-e','setInterval(()=>{},1e3)'],{stdio:'ignore'});setInterval(()=>{},1e3)";
  const one = spawn(process.execPath, ['-e', child], { stdio: 'ignore' });
  const neighbor = spawn(process.execPath, ['-e', 'setInterval(()=>{},1e3)'], { stdio: 'ignore' });
  try {
    let group = [];
    for (let i = 0; i < 20 && group.length < 2; i++) {
      await pause(200);
      group = family(programs(), one.pid);
    }
    assert.ok(group.length >= 2);
    stopFamily(one.pid);
    await pause(300);
    const now = programs();
    assert.deepEqual(
      group.filter((g) => now.some((p) => p.pid === g.pid && p.started === g.started)),
      [],
    );
    assert.ok(now.some((p) => p.pid === neighbor.pid));
  } finally {
    neighbor.kill();
  }
});

test('each run knows its own Linux containers, and its changes use the same mark', () => {
  const other = labelOf('D:\\Work\\other');
  assert.equal(other, 'openspec-autobuild=d:/work/other');
  assert.notEqual(labelOf(), other);
  process.env.AUTOBUILD_RUN = 'D:\\Work\\other';
  assert.equal(labelOf(), other, 'a change is in another folder and takes the mark of the run');
  delete process.env.AUTOBUILD_RUN;
});
