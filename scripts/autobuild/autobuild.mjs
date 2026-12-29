// Builds the OpenSpec changes of config.mjs in order, each in its own Claude Code session.
//
//   pnpm autobuild:start      start in the background, or go on where it stopped (--retry: also what got stuck)
//   pnpm autobuild:status     what is happening now
//   pnpm autobuild:stop       stop after the current step (--now: at once)
//
// For each change: a session builds it, this script runs all checks itself, a new session reviews it,
// and problems go back until no serious one is left. Then the change is archived and committed on a
// local branch. Nothing is ever pushed.
//
// This is the script that builds the first version of the program. The program will replace it.
import { spawn, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { command, git, privateNames, runChecks as realChecks } from './checks.mjs';
import { session as realSession } from './claude.mjs';
import { branch, changes as allChanges, HOME, limits } from './config.mjs';
import { watchDocker } from './docker.mjs';
import { removeOwn } from './linux.mjs';
import { programs, stopFamily } from './processes.mjs';
import * as ask from './prompts.mjs';
import { cost, readOr, REPORT, section, time, word, writeReport } from './report.mjs';
import { untested } from './scenarios.mjs';

const SCRIPT = fileURLToPath(import.meta.url);
const STATE = join(HOME, 'state.json');
const PID = join(HOME, 'run.pid');
const STOP = join(HOME, 'STOP');
const TRAILER = 'Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>';
const MINUTE = 60_000;

class Stuck extends Error {}
class Stopped extends Error {}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = (at = Date.now()) => new Date(at).toLocaleString('sv').slice(0, 16);

/** Waits, but not longer than until somebody asks to stop. */
async function restUntil(ms) {
  for (const end = Date.now() + ms; Date.now() < end && !existsSync(STOP);)
    await pause(Math.min(10_000, end - Date.now()));
}

/** Until the usage window resets when the service named the time, otherwise 20 minutes. */
export function waitFor(kind, window, now = Date.now()) {
  const left = (window?.resetsAt ?? 0) * 1000 - now;
  if (kind !== 'limit' || window?.status !== 'rejected' || left <= 0) return 20 * MINUTE;
  // The window of five hours resets at that minute. A longer one may be lifted earlier, so look each hour.
  return left <= 5.1 * 60 * MINUTE ? left + MINUTE : 60 * MINUTE;
}

const list = (problems) =>
  problems
    .map(
      (p) =>
        `- ${p.id} ${p.severity}: ${p.title}\n  Where: ${p.where}\n  How to see it: ${p.howToSeeIt}`,
    )
    .join('\n');

/** The change to build next, or nothing. */
export function nextChange(changes, state) {
  const status = (name) => state.changes[name]?.status;
  const left = changes.filter((c) => status(c.name) !== 'done');
  const waitsFor = (c, name) =>
    c.needs.some(
      (n) => n === name || waitsFor(changes.find((d) => d.name === n) ?? { needs: [] }, name),
    );
  const ready = (c) => c.needs.every((n) => status(n) === 'done');
  const again = left.filter(
    (c) => status(c.name) === 'stuck' && state.changes[c.name].tries < limits.tries && ready(c),
  );
  // A stuck change that most others wait for goes first, before more changes are built around it.
  const others = left.length - 1;
  return (
    again.find((c) => left.filter((d) => waitsFor(d, c.name)).length > others / 2) ??
    left.find((c) => status(c.name) !== 'stuck' && ready(c)) ??
    again[0]
  );
}

export async function run({
  changes = allChanges,
  session = realSession,
  runChecks = realChecks,
  archive = archiveChange,
  watch = watchDocker,
  wait = restUntil,
  retry = false,
} = {}) {
  mkdirSync(join(HOME, 'logs'), { recursive: true });
  rmSync(STOP, { force: true });
  const state = JSON.parse(readOr(STATE, '{"changes":{}}'));
  Object.assign(state, { needs: '', alarm: '', step: null, end: '' });
  const save = () => {
    writeFileSync(STATE, JSON.stringify(state, null, 2));
    writeReport(changes, state);
  };
  let current = '';
  const say = (text) => {
    const line = `${stamp()}  ${current ? `[${current}] ` : ''}${text}`;
    console.log(line);
    appendFileSync(join(HOME, 'run.log'), `${line}\n`);
  };
  const doing = (title) => {
    state.step = { change: current, title, since: Date.now() };
    save();
  };
  const stopIfAsked = () => {
    if (existsSync(STOP)) throw new Stopped('Stopped, as asked.');
    if (state.alarm) throw new Stopped(state.alarm);
  };
  const merging = () => existsSync(git('rev-parse', '--git-path', 'MERGE_HEAD'));
  const commit = (message, empty = false) => {
    git('add', '-A');
    if (!empty && !merging() && !git('diff', '--cached', '--name-only')) return;
    git('commit', '--quiet', ...(empty ? ['--allow-empty'] : []), '-m', message, '-m', TRAILER);
  };

  privateNames();
  if (git('rev-parse', '--abbrev-ref', 'HEAD') !== branch) {
    if (git('status', '--porcelain'))
      throw new Error(`Commit your work first, then switch to ${branch}.`);
    git('switch', ...(git('branch', '--list', branch) ? [branch] : ['-c', branch]));
  }

  /** One step of a change. Continues after limits and crashes. */
  async function talk(
    name,
    s,
    title,
    prompt,
    { fresh = false, resume, anew = prompt, ...options } = {},
  ) {
    let id = fresh ? resume : s.session;
    let next = prompt;
    let busy = 0;
    for (let failures = 0; ;) {
      stopIfAsked();
      s.talks = (s.talks ?? 0) + 1;
      const log = join(HOME, 'logs', `${name}-${String(s.talks).padStart(2, '0')}-${title}.jsonl`);
      say(`session: ${title}${id ? ' (goes on)' : ''}`);
      doing(title);
      const started = Date.now();
      const r = await session({
        ...options,
        prompt: next,
        resume: id,
        name: `autobuild ${name}: ${title}`,
        log,
        say,
      });
      // A continued session reports its cost with everything before it, so only its last number counts.
      if (r.cost !== null) {
        s.costs ??= {};
        if (id && id !== r.sessionId) delete s.costs[id];
        s.costs[r.sessionId] = r.cost;
      }
      id = r.sessionId;
      if (!fresh) s.session = id;
      state.needs = '';
      save();
      if (git('rev-parse', '--abbrev-ref', 'HEAD') !== branch)
        throw new Error(
          `The session "${title}" of ${name} left the branch ${branch}. Look at it before you go on.`,
        );
      if (r.ok && (!options.schema || r.data)) return r;

      const why = (r.why || 'no usable answer').slice(0, 300);
      if (r.kind === 'owner')
        state.needs = `Claude Code cannot work: ${why} Sign in again with "claude" in a terminal. The build tries again every 20 minutes.`;
      if (r.kind === 'limit' || r.kind === 'owner' || (r.kind === 'busy' && busy++ < 72)) {
        const ms = waitFor(r.kind, r.window);
        say(`waits until ${stamp(Date.now() + ms)}: ${why}`);
        doing(`waits until ${stamp(Date.now() + ms)}, then goes on with ${title}`);
        await wait(ms);
      } else {
        // A long session that broke did some work, so this is a new problem and not the same one again.
        failures = Date.now() - started > 20 * MINUTE ? 1 : failures + 1;
        say(`session ended early: ${why}`);
        if (failures >= 4)
          throw new Stuck(
            `The session "${title}" ended early ${failures} times in a row. The last reason: ${why}`,
          );
        // When continuing did not help twice, the session itself may be the problem.
        if (r.kind === 'lost' || failures === 3) id = undefined;
        await wait([1, 5, 20][failures - 1] * MINUTE);
      }
      next = id
        ? `${ask.goOn}\n\nThe last instruction was:\n\n${prompt}`
        : fresh
          ? anew
          : `${prompt}\n\n${ask.goOn}`;
    }
  }

  /** Checks and sends failures back until all pass. `what` is null for the last look at everything. */
  async function checksUntilGood(what, name, s) {
    for (let round = 0; ; round++) {
      stopIfAsked();
      doing('checks');
      const { report, notChecked } = await runChecks(what, s.base, { say });
      s.notChecked = notChecked;
      if (!report) return;
      if (round >= limits.fixRounds)
        throw new Stuck(
          `These checks still fail after ${round} rounds of fixing:\n\n${report.slice(0, 3000)}`,
        );
      await talk(name, s, `fix-checks-${round + 1}`, ask.fixChecks(name, report));
    }
  }

  /** What a reviewer left behind is kept as a file and does not get into the work. */
  function setAside(name, s) {
    if (!git('status', '--porcelain')) return;
    git('add', '-A');
    const file = join(HOME, `left-by-review-${name}-${s.talks}.patch`);
    writeFileSync(file, `${git('diff', '--cached', '--binary')}\n`);
    git('reset', '--hard', '--quiet');
    say(`the reviewer changed files. They were put back, and are kept in ${file}`);
  }

  async function review(name, s) {
    const title = `review-${s.reviews + 1}`;
    const known = s.problems.filter((p) => p.state !== 'fixed');
    const { all } = untested(name);
    const task = ask.review(name, list(known));
    const options = { fresh: true, readOnly: true, schema: ask.reviewSchema, anew: task };
    s.reviewing = true;
    let r = await talk(name, s, title, task, options);
    setAside(name, s);
    const missing = [
      ...all.filter(
        (full) => !r.data.scenarios.some((x) => x.scenario.includes(full.split(' > ')[1])),
      ),
      ...known.filter((p) => !r.data.earlier.some((e) => e.id === p.id)).map((p) => p.id),
    ];
    if (missing.length) {
      say(
        `the review leaves out ${missing.length} scenarios or earlier problems, so it is asked once more`,
      );
      const more = ask.reviewRest(missing.map((m) => `- ${m}`).join('\n'));
      r = await talk(name, s, `${title}-rest`, more, { ...options, resume: r.sessionId });
      setAside(name, s);
    }
    s.reviewing = false;
    s.reviews += 1;
    s.live = r.data.whatIRan;
    for (const p of known) {
      const answer = r.data.earlier.find((e) => e.id === p.id);
      if (answer) p.state = answer.fixed ? 'fixed' : 'open';
    }
    for (const p of r.data.problems) {
      // Without steps to see it, a problem is only a note.
      const severity = p.howToSeeIt.trim() ? p.severity : 'could';
      s.problems.push({
        ...p,
        severity,
        id: `P${s.problems.length + 1}`,
        review: s.reviews,
        state: 'open',
      });
    }
    const open = s.problems.filter((p) => p.state === 'open');
    const must = open.filter((p) => p.severity === 'must');
    if (must.length) s.serious += 1;
    say(`review ${s.reviews}: ${must.length} must, ${open.length - must.length} smaller`);
    save();
    return { open, must };
  }

  /** Brings the work of the first try back. Returns the files in which it does not fit. */
  function takeBack(name, s) {
    try {
      git('merge', '--no-ff', '-m', `${name}: go on with the saved work`, '-m', TRAILER, s.kept);
      say(`goes on with the work kept on ${s.kept}`);
      return [];
    } catch (error) {
      if (!merging()) throw error;
      const files = git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean);
      say(
        `the work kept on ${s.kept} has to be brought together with newer work in: ${files.join(', ')}`,
      );
      return files;
    }
  }

  async function build({ name }) {
    const s = (state.changes[name] ??= {});
    const dir = `openspec/changes/${name}`;
    if (!s.base) {
      commit(`${name}: start`, true);
      Object.assign(s, { base: git('rev-parse', 'HEAD'), reviews: 0, serious: 0 });
      s.started ??= Date.now();
      s.problems ??= [];
    }
    s.status = 'building';
    save();
    // It was archived, and the script ended before it could commit.
    if (!existsSync(dir)) return finish(name, s);

    // Stopped in the middle of a review. The work was committed before, so what is left is not part of it.
    if (s.reviewing) setAside(name, s);
    s.reviewing = false;

    if (s.kept && !s.back) {
      s.back = { conflicts: takeBack(name, s) };
      save();
    }
    if (s.back && !s.back.done) {
      const known = list(s.problems.filter((p) => p.state !== 'fixed'));
      const prompt = ask.goOnWithStuck(name, {
        why: s.why,
        problems: known,
        conflicts: s.back.conflicts,
      });
      await talk(name, s, 'go-on', prompt);
      s.problems.filter((p) => p.state === 'open').forEach((p) => (p.state = 'worked'));
      s.back.done = true;
      save();
    } else if (/^- \[ \]/m.test(readFileSync(`${dir}/tasks.md`, 'utf8'))) {
      const prompt = ask.implement(name);
      await talk(
        name,
        s,
        'build',
        s.session ? `${ask.goOn}\n\nThe task was:\n\n${prompt}` : prompt,
      );
    }

    for (;;) {
      await checksUntilGood(name, name, s);
      commit(`${name}: ${s.reviews ? `fix after review ${s.reviews}` : 'build'}`);
      if (s.polished) break;
      const { open, must } = await review(name, s);
      if (!open.some((p) => p.severity !== 'could')) break;
      if (must.length && s.reviews >= limits.reviews)
        throw new Stuck(
          `After ${s.reviews} reviews, serious problems are still there:\n\n${list(must)}`,
        );
      let prompt = ask.fixProblems(
        name,
        list(open),
        must.length > 0 && s.serious >= limits.stepBackFrom,
      );
      if (must.length && s.serious >= limits.newSessionAfter && !s.renewed) {
        say(`${s.serious} reviews found serious problems, so a new session takes over`);
        prompt = ask.takeOver(name, list(open), list(s.problems.filter((p) => p.state !== 'open')));
        s.renewed = s.reviews;
        delete s.session;
      }
      await talk(name, s, `fix-review-${s.reviews}`, prompt);
      open.forEach((p) => (p.state = 'worked'));
      // Smaller problems get one round of fixing. Serious ones are always reviewed again.
      if (!must.length) s.polished = true;
      save();
    }

    const evidence = readOr(`${dir}/evidence.md`);
    const tasks = readFileSync(`${dir}/tasks.md`, 'utf8');
    Object.assign(s, {
      different: section(evidence, 'Different from the plan'),
      decisions: section(evidence, 'Decisions'),
      forYou: [section(evidence, 'Needs the owner'), section(tasks, 'Workflow follow-up')]
        .filter(Boolean)
        .join('\n'),
      summary: section(readFileSync(`${dir}/proposal.md`, 'utf8'), 'What Changes'),
    });
    save();
    await archive(name);
    finish(name, s);
  }

  function finish(name, s) {
    commit(`${name}: done`);
    Object.assign(s, { status: 'done', ended: Date.now() });
    save();
    say(`finished in ${time(s.ended - s.started)} after ${s.reviews} reviews`);
  }

  /** Keeps unfinished work on its own branch, and goes back to the last good state. */
  function putAside(name, { message: why }) {
    const s = state.changes[name];
    const kept = `stuck/${name}-${Date.now().toString(36)}`;
    git('switch', '--quiet', '-c', kept);
    commit(`${name}: stuck`, true);
    git('switch', '--quiet', '-C', branch, s.base);
    const { tries = 0, reviews, started, problems, costs, talks } = s;
    state.changes[name] = {
      ...{ status: 'stuck', why, kept, tries: tries + 1, reviews, started, problems, costs, talks },
      ended: Date.now(),
    };
    save();
    say(`STUCK, kept on ${kept}: ${why.slice(0, 300)}`);
  }

  /** After the last change: all checks once more on the result, because archiving changed files too. */
  async function lastLook() {
    const last = (state.last ??= {});
    const result = git('rev-parse', 'HEAD^{tree}');
    if (last.passed === result) return;
    last.base ??= git('rev-parse', 'HEAD');
    await checksUntilGood(null, 'last-look', last);
    commit('Repair what the last checks found');
    last.passed = git('rev-parse', 'HEAD^{tree}');
    save();
  }

  const unwatch = await watch(() => {
    const step = state.step ? `${state.step.change}, ${state.step.title}` : 'no step';
    state.alarm = `Docker went down or started again at ${stamp()} (${step}). The build stops after this step, because it may have been the reason. Look at .autobuild/logs first.`;
    say(`ALARM: ${state.alarm}`);
    save();
  });
  try {
    if (retry)
      for (const s of Object.values(state.changes))
        if (s.status === 'stuck') s.tries = limits.tries - 1;
    for (let change; (change = nextChange(changes, state));) {
      current = change.name;
      stopIfAsked();
      const s = state.changes[change.name];
      if (s?.status === 'stuck') {
        const { why, kept, tries, started, problems, costs, talks } = s;
        state.changes[change.name] = { why, kept, tries, started, problems, costs, talks };
      }
      try {
        await build(change);
      } catch (error) {
        if (!(error instanceof Stuck)) throw error;
        putAside(change.name, error);
      }
      current = '';
    }
    const open = changes.filter((c) => state.changes[c.name]?.status !== 'done').map((c) => c.name);
    for (const name of open)
      if (state.changes[name]?.status !== 'stuck') state.changes[name] = { status: 'waiting' };
    current = 'last-look';
    stopIfAsked();
    try {
      if (open.length < changes.length) await lastLook();
    } catch (error) {
      if (!(error instanceof Stuck)) throw error;
      open.push('the last checks');
      state.needs = `The last checks of the whole result did not pass:\n\n${error.message}`;
    }
    current = '';
    state.end = open.length
      ? `Ended. Not finished: ${open.join(', ')}.`
      : `Ended. All ${changes.length} changes are finished.`;
    say(`THE END. ${state.end} See ${REPORT}.`);
  } catch (error) {
    current = '';
    if (!(error instanceof Stopped)) {
      state.end = `Ended because of an error in the script: ${error.message}`;
      say(`THE END, because of an error in the script: ${error.stack}`);
      throw error;
    }
    state.end = `${error.message} "pnpm autobuild:start" goes on from here.`;
    say(state.end);
  } finally {
    unwatch();
    state.step = null;
    save();
  }
  return state;
}

async function archiveChange(name) {
  const { ok, out } = await command(`pnpm exec openspec archive ${name} --yes`, { minutes: 5 });
  if (!ok || existsSync(`openspec/changes/${name}`))
    throw new Stuck(`OpenSpec could not archive the change:\n${out.slice(-1500)}`);
  const valid = await command('pnpm specs', { minutes: 5 });
  if (!valid.ok)
    throw new Stuck(`The specs are not valid after archiving:\n${valid.out.slice(-1500)}`);
}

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

/** The process id of the run of this folder, or 0. A stranger with the same number does not count. */
function running() {
  const pid = Number(readOr(PID, '0'));
  const found = pid ? programs().find((p) => p.pid === pid) : null;
  return found?.command.toLowerCase().includes(SCRIPT.toLowerCase()) ? pid : 0;
}

function status() {
  const state = JSON.parse(readOr(STATE, '{"changes":{}}'));
  const pid = running();
  const done = allChanges.filter((c) => state.changes[c.name]?.status === 'done').length;
  const last = readOr(join(HOME, 'run.log')).trim().split('\n');
  console.log(
    `${pid ? 'Running' : 'Not running'}. ${done} of ${allChanges.length} changes are finished.`,
  );
  if (pid && state.step)
    console.log(
      `Now: ${state.step.change}, ${state.step.title}, for ${time(Date.now() - state.step.since)}.`,
    );
  else if (pid) console.log('Now: getting ready.');
  if (pid && existsSync(STOP)) console.log('It stops after this step.');
  if (!pid)
    console.log(
      state.end ||
        `It ended without a word${last[0] ? `, last seen ${last.at(-1).slice(0, 16)}` : ''}. "pnpm autobuild:start" starts it or goes on.`,
    );
  if (state.needs) console.log(`Needs you: ${state.needs}`);
  if (state.alarm) console.log(`Needs you: ${state.alarm}`);
  console.log('');
  for (const { name } of allChanges) {
    const s = state.changes[name] ?? { status: 'pending' };
    const facts = [
      s.started ? time((s.ended ?? Date.now()) - s.started) : '',
      s.reviews ? `${s.reviews} reviews` : '',
      s.costs ? `$${cost(s).toFixed(0)} at API prices` : '',
    ].filter(Boolean);
    console.log(
      `  ${name.padEnd(20)} ${word[s.status]}${facts.length ? ` (${facts.join(', ')})` : ''}`,
    );
  }
  console.log(`\nLast lines of ${resolve(HOME, 'run.log')}:\n${last.slice(-8).join('\n')}`);
  console.log(`\nReport: ${resolve(REPORT)}`);
}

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
  process.chdir(resolve(SCRIPT, '../../..'));
  const [what, ...flags] = process.argv.slice(2);
  if (what === 'status') status();
  else if (what === 'stop') {
    const pid = running();
    if (!pid) console.log('It is not running.');
    else if (flags.includes('--now')) {
      stopFamily(pid);
      const left = removeOwn();
      const state = JSON.parse(readOr(STATE, '{"changes":{}}'));
      state.end = 'Stopped at once, as asked. "pnpm autobuild:start" goes on from here.';
      writeFileSync(STATE, JSON.stringify(state, null, 2));
      console.log(
        `Stopped${left ? ', with its Linux container' : ''}. "pnpm autobuild:start" goes on from here.`,
      );
    } else {
      writeFileSync(STOP, '');
      console.log(
        'It stops after the current step. That can take a while. "pnpm autobuild:stop --now" stops at once.',
      );
    }
  } else if (running()) {
    console.log('It is already running. See "pnpm autobuild:status".');
    process.exitCode = 1;
  } else if (what === 'start') await start(flags.filter((f) => f === '--retry'));
  else if (what === 'run') {
    mkdirSync(HOME, { recursive: true });
    writeFileSync(PID, String(process.pid));
    const path = readOr(join(HOME, 'path.txt'));
    if (path) process.env.PATH = path;
    stayAwake();
    try {
      await run({ retry: flags.includes('--retry') });
    } catch (error) {
      console.error(error);
      process.exitCode = 1;
    }
    rmSync(PID, { force: true });
    process.exit();
  } else
    console.log('Use "pnpm autobuild:start", "pnpm autobuild:status" or "pnpm autobuild:stop".');
}
