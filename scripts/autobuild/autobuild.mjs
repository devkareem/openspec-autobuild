// Builds the pending OpenSpec changes, several at the same time where the plan allows it.
//
//   pnpm autobuild:plan       work out what can be built at the same time, and show it. With names: only these
//   pnpm autobuild:start      start in the background, or go on where it stopped (--retry: also what got stuck)
//   pnpm autobuild:status     what is happening now
//   pnpm autobuild:stop       stop after the current steps (--now: at once)
//
// For each change: a session builds it, and this script runs all checks itself. Three new sessions review
// it at the same time, each in a copy of its own. Serious problems go back, and the repairs are reviewed
// until none is left. Then it is brought together with what others finished, archived, and committed on
// a local branch. Nothing is ever pushed.
//
//   plan.mjs        which change needs which, and what can start now
//   coordinate.mjs  a folder, a branch and a program for each change, and one result
//   lane.mjs        one change in its own folder, with its second try
//   change.mjs      the way of one change, from the first session to the commit
//   copy.mjs        the copy of the project that a reviewer works in
//
// This is the script that builds the first version of the program. The program will replace it.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { pause, restUntil, STOP, waitFor } from './change.mjs';
import { git, privateNames } from './checks.mjs';
import { session } from './claude.mjs';
import { HOME } from './config.mjs';
import { coordinate, laneFolder, SCRIPT } from './coordinate.mjs';
import { PID, readState, runningIn, writeState } from './files.mjs';
import { runLane } from './lane.mjs';
import { removeOwn } from './linux.mjs';
import { finishedChanges, makePlan, outOfDate, PLAN, readPlan, show } from './plan.mjs';
import { giveWay, programs, stopFamily } from './processes.mjs';
import { planOf, planSchema } from './prompts.mjs';
import { cost, readOr, REPORT, spentOn, time, word } from './report.mjs';

/** Asks Windows not to sleep while this script runs. It changes no settings. */
function stayAwake() {
  if (process.platform !== 'win32') return;
  const script = `
    $t = Add-Type -PassThru -Name Awake -Namespace Autobuild -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'
    while (Get-Process -Id ${process.pid} -ErrorAction SilentlyContinue) { [void]$t::SetThreadExecutionState([uint32]"0x80000001"); Start-Sleep -Seconds 30 }`;
  spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], {
    stdio: 'ignore',
    windowsHide: true,
  }).unref();
}

const running = () => runningIn('.', SCRIPT);

function status() {
  const state = readState();
  const pid = running();
  const names = [...new Set([...Object.keys(state.changes), ...(state.order ?? [])])];
  const done = names.filter((name) => state.changes[name]?.status === 'done').length;
  const last = readOr(join(HOME, 'run.log')).trim().split('\n');
  console.log(
    `${pid ? 'Running' : 'Not running'}. ${done} of ${names.length} changes are finished.`,
  );
  const now = [...Object.values(state.steps ?? {}), state.step].filter(Boolean);
  if (pid)
    for (const s of now)
      console.log(`Now: ${s.change}, ${s.title}, for ${time(Date.now() - s.since)}.`);
  if (pid && !now.length) console.log('Now: getting ready.');
  if (pid && existsSync(STOP)) console.log('It stops after these steps.');
  if (!pid)
    console.log(
      state.end ||
        `It ended without a word${last[0] ? `, last seen ${last.at(-1).slice(0, 16)}` : ''}. "pnpm autobuild:start" starts it or goes on.`,
    );
  if (state.needs) console.log(`Needs you: ${state.needs}`);
  if (state.alarm) console.log(`Needs you: ${state.alarm}`);
  console.log('');
  for (const name of names) {
    const s = state.changes[name] ?? { status: 'pending' };
    const small =
      s.status === 'done' ? (s.problems ?? []).filter((p) => p.state === 'open').length : 0;
    const facts = [
      s.started ? time((s.ended ?? Date.now()) - s.started) : '',
      s.reviews ? `${s.reviews} reviews` : '',
      spentOn(s),
      small ? `${small} small problems on the list` : '',
      s.costs ? `$${cost(s).toFixed(0)} at API prices` : '',
    ].filter(Boolean);
    console.log(
      `  ${name.padEnd(24)} ${word[s.status]}${facts.length ? ` (${facts.join(', ')})` : ''}`,
    );
  }
  console.log(`\nLast lines of ${resolve(HOME, 'run.log')}:\n${last.slice(-8).join('\n')}`);
  console.log(`\nReport: ${resolve(REPORT)}`);
}

/** Asks a session that only reads for the plan. It waits for the usage limit like every other one. */
async function plan(only) {
  if (git('status', '--porcelain'))
    throw new Error('Commit your work first. The plan is about what is committed.');
  mkdirSync(join(HOME, 'logs'), { recursive: true });
  const ask = async (pending, wrong) => {
    for (let failures = 0; ;) {
      const r = await session({
        name: 'autobuild plan',
        prompt: planOf(pending, finishedChanges(), wrong),
        schema: planSchema,
        readOnly: true,
        log: join(HOME, 'logs', `plan-${Date.now().toString(36)}.jsonl`),
        say: (text) => console.log(`  ${text}`),
      });
      if (r.ok && r.data) return r.data;
      if (r.kind === 'owner') throw new Error(`Claude Code cannot work: ${r.why}`);
      if (r.kind !== 'limit' && ++failures === 3) throw new Error(`No plan: ${r.why}`);
      const ms = r.kind === 'limit' ? waitFor(r.kind, r.window) : 60_000;
      console.log(`  waits ${time(ms)}: ${r.why || 'no usable answer'}`);
      await restUntil(ms);
    }
  };
  console.log('A session reads all pending changes. That takes some minutes.');
  console.log(`\n${show(await makePlan({ ask, only }))}\n`);
  // The session only reads. When a file is different now, the owner sees it here and not in a commit.
  const left = git('status', '--porcelain');
  if (left) console.log(`These files changed in the meantime. Look at them:\n${left}\n`);
  console.log(`Saved in ${resolve(PLAN)}. "pnpm autobuild:start" builds it.`);
}

/** Ends the run and what it started, also a program of a change that lost the run. */
function stopNow(pid) {
  const list = programs();
  const state = readState();
  const lost = (state.order ?? []).map((name) => runningIn(laneFolder(name), SCRIPT, list));
  for (const one of new Set([pid, ...lost])) if (one) stopFamily(one);
  const left = removeOwn();
  state.end = 'Stopped at once, as asked. "pnpm autobuild:start" goes on from here.';
  writeState(state);
  console.log(
    `Stopped${left ? ', with its Linux container' : ''}. "pnpm autobuild:start" goes on from here.`,
  );
}

/** The turn to bring a change in, asked from the coordinator that started this program. */
export const turnFrom = (parent) => ({
  take: () =>
    new Promise((done) => {
      parent.once('message', (message) => done(message.newest));
      if (parent.connected) parent.send({ take: true });
    }),
  give: () => void (parent.connected && parent.send({ give: true })),
});

/** Starts the run outside of this terminal, so that it goes on when the terminal or the session closes. */
async function start(flags) {
  mkdirSync(HOME, { recursive: true });
  rmSync(PID, { force: true });
  // Windows starts it with fresh settings, so it gets the search path of now from a file.
  writeFileSync(join(HOME, 'path.txt'), process.env.PATH ?? process.env.Path ?? '');
  const log = resolve(HOME, 'out.log');
  if (process.platform === 'win32') {
    const line = `cmd.exe /d /s /c ""${process.execPath}" "${SCRIPT}" run ${flags.join(' ')} >> "${log}" 2>&1"`;
    const quoted = (text) => `'${text.replaceAll("'", "''")}'`;
    const script = `$look = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }
      $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = ${quoted(line)}; CurrentDirectory = ${quoted(resolve('.'))}; ProcessStartupInformation = $look }
      exit $r.ReturnValue`;
    const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], {
      encoding: 'utf8',
    });
    if (r.status !== 0) throw new Error(`Windows did not start it (${r.status}): ${r.stderr}`);
  } else {
    spawn(
      'sh',
      ['-c', `exec "${process.execPath}" "${SCRIPT}" run ${flags.join(' ')} >> "${log}" 2>&1`],
      {
        detached: true,
        stdio: 'ignore',
      },
    ).unref();
  }
  for (let i = 0; i < 30; i++) {
    await pause(1000);
    if (running())
      return console.log('It runs in the background. "pnpm autobuild:status" shows what it does.');
  }
  console.log(`It did not start. See ${log}.`);
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [what, ...given] = process.argv.slice(2);
  // The program of one change works in the folder of that change, and all others in this one.
  if (what !== 'lane') process.chdir(resolve(SCRIPT, '../../..'));
  const flags = given.filter((g) => g.startsWith('--'));
  const names = given.filter((g) => !g.startsWith('--'));
  const work = async (doing) => {
    mkdirSync(HOME, { recursive: true });
    writeFileSync(PID, String(process.pid));
    try {
      await doing();
    } catch (error) {
      console.error(error);
      process.exitCode = 1;
    }
    rmSync(PID, { force: true });
    process.exit();
  };
  const retry = flags.includes('--retry');
  if (what === 'status') status();
  else if (what === 'lane') {
    const [name, log] = names;
    // Without the coordinator nobody would take the result, so it stops after its step.
    process.on('disconnect', () => writeFileSync(STOP, ''));
    await work(() => runLane({ name, log, retry, turn: turnFrom(process) }));
  } else if (what === 'stop') {
    const pid = running();
    if (flags.includes('--now')) stopNow(pid);
    else if (!pid) console.log('It is not running.');
    else {
      writeFileSync(STOP, '');
      console.log(
        'It stops after the current steps. That can take a while. "pnpm autobuild:stop --now" stops at once.',
      );
    }
  } else if (running()) {
    console.log('It is already running. See "pnpm autobuild:status".');
    process.exitCode = 1;
  } else if (what === 'plan' || what === 'start') {
    try {
      if (what === 'plan') await plan(names);
      else {
        privateNames();
        const old = outOfDate(readPlan());
        if (old.length) throw new Error(`Make a new plan. These were edited: ${old.join(', ')}.`);
        await start(retry ? ['--retry'] : []);
      }
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  } else if (what === 'run') {
    const path = readOr(join(HOME, 'path.txt'));
    if (path) process.env.PATH = path;
    // Its changes and their sessions mark their Linux containers with it.
    process.env.AUTOBUILD_RUN = resolve('.');
    stayAwake();
    giveWay();
    await work(() => coordinate({ plan: readPlan(), retry }));
  } else
    console.log(
      'Use "pnpm autobuild:plan", "pnpm autobuild:start", "pnpm autobuild:status" or "pnpm autobuild:stop".',
    );
}
