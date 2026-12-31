// Builds the changes of the plan, several at the same time. Each has a folder, a branch and a program
// of its own next to this folder. Finished ones come into the branch of this folder one after another.
import { fork } from 'node:child_process';
import {
  closeSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  openSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pause, restUntil, stamp, STOP, Stopped, Stuck, worker } from './change.mjs';
import {
  command,
  git,
  NAMES,
  openTasks,
  privateNames,
  runChecks as realChecks,
} from './checks.mjs';
import { session as realSession } from './claude.mjs';
import { branch, branchOf, HOME } from './config.mjs';
import { watchDocker } from './docker.mjs';
import { readState, removeLinks, writeState } from './files.mjs';
import { sayInto } from './lane.mjs';
import { finishedChanges, outOfDate, startable } from './plan.mjs';
import { ANSWERS } from './prompts.mjs';
import { turnFile } from './queue.mjs';
import { REPORT, writeReport } from './report.mjs';

export const SCRIPT = fileURLToPath(new URL('autobuild.mjs', import.meta.url));

/** Next to this folder and not inside of it, so that no tool finds the packages or settings of the other. */
export const laneFolder = (name, main = resolve('.')) =>
  join(dirname(main), `${basename(main)}-lanes`, name);

function forkLane({ name, folder, log, retry }) {
  const out = openSync(join(folder, HOME, 'out.log'), 'a');
  const child = fork(SCRIPT, ['lane', name, log, ...(retry ? ['--retry'] : [])], {
    cwd: folder,
    stdio: ['ignore', out, out, 'ipc'],
    windowsHide: true,
  });
  closeSync(out);
  return child;
}

const install = (folder) => command('pnpm install --frozen-lockfile', { cwd: folder });

/** The folder and the branch of a change, new or as they were left. */
async function openLane(change, known, prepare) {
  const { name } = change;
  const folder = laneFolder(name);
  const own = branchOf(name);
  if (!existsSync(folder)) {
    const isThere = Boolean(git('branch', '--list', own));
    if (isThere && !known?.status)
      throw new Error(`The branch ${own} exists already, and this run did not make it.`);
    const goesOn = isThere && ['building', 'owner'].includes(known.status);
    git('worktree', 'add', '--force', ...(goesOn ? [folder, own] : ['-B', own, folder, 'HEAD']));
  }
  mkdirSync(join(folder, HOME), { recursive: true });
  copyFileSync(NAMES, join(folder, NAMES));
  const answers = change.questions.map((q) => `- ${q.question}\n  The owner says: ${q.answer}`);
  if (change.simpler)
    answers.push(
      `- Advice from before the start, by a session that read all changes. Take this way where it fits the specs: ${change.simpler}`,
    );
  writeFileSync(join(folder, ANSWERS), answers.join('\n'));
  if (known?.status && !readState(folder, null)) writeState({ changes: { [name]: known } }, folder);
  const installed = await prepare(folder);
  return { folder, why: installed?.ok === false ? installed.out : '' };
}

export async function coordinate({
  plan,
  retry = false,
  startLane = forkLane,
  prepare = install,
  watch = watchDocker,
  session = realSession,
  runChecks = realChecks,
  wait = restUntil,
  look = 2000,
} = {}) {
  mkdirSync(join(HOME, 'logs'), { recursive: true });
  rmSync(STOP, { force: true });
  // No change is being built yet, so nobody has this turn any more.
  rmSync(turnFile(), { force: true });
  const log = resolve(HOME, 'run.log');
  const write = sayInto([log]);
  const state = readState();
  Object.assign(state, { needs: '', alarm: '', end: '', step: null, steps: {} });
  state.order = plan.changes.map((c) => c.name);
  let saved = '';
  const save = () => {
    const now = JSON.stringify(state);
    if (now === saved) return;
    saved = now;
    writeState(state);
    writeReport(state);
  };

  privateNames();
  if (git('rev-parse', '--abbrev-ref', 'HEAD') !== branch) {
    if (git('status', '--porcelain'))
      throw new Error(`Commit your work first, then switch to ${branch}.`);
    git('switch', ...(git('branch', '--list', branch) ? [branch] : ['-c', branch]));
  }
  const edited = outOfDate(plan);
  if (edited.length)
    throw new Error(
      `These changes were edited after the plan was made: ${edited.join(', ')}. Make a new one with "pnpm autobuild:plan".`,
    );

  const lanes = new Map();
  const opening = new Set();
  const line = [];
  let failed = '';
  const stopping = () => existsSync(STOP) || Boolean(state.alarm) || Boolean(failed);
  const newest = () => git('rev-parse', 'HEAD');
  const status = (name) => state.changes[name]?.status;

  /** Only one change at a time is brought in. Its name is saved, so it is still its turn after a crash. */
  const nextTurn = () => {
    if (state.turn || !line.length) return;
    state.turn = line.shift();
    save();
    lanes.get(state.turn).child.send({ newest: newest() });
  };
  const giveBack = (name) => {
    if (line.includes(name)) line.splice(line.indexOf(name), 1);
    if (state.turn === name) state.turn = '';
    save();
    nextTurn();
  };
  const heard = (name, message) => {
    if (message.give) giveBack(name);
    if (!message.take) return;
    if (state.turn === name) lanes.get(name).child.send({ newest: newest() });
    else line.push(name);
    nextTurn();
  };

  /** Takes over what the program of a change says about itself. */
  const listen = () => {
    const needs = new Set();
    for (const [name, { folder }] of lanes) {
      const own = readState(folder, null);
      if (!own) continue;
      if (own.changes[name]) state.changes[name] = own.changes[name];
      if (own.step) state.steps[name] = own.step;
      if (own.needs) needs.add(own.needs);
    }
    state.needs = [...needs].join('\n');
    save();
  };

  /** Brings a finished change into this branch, and keeps its logs. */
  const bringIn = (name, folder) => {
    git('merge', '--ff-only', '--quiet', branchOf(name));
    write(name, `is in ${branch} now`);
    cpSync(join(folder, HOME, 'logs'), join(HOME, 'logs', name), { recursive: true });
    try {
      // Everything in it was committed, except what Git ignores.
      if (git('-C', folder, 'status', '--porcelain')) throw new Error('it has unsaved files');
      removeLinks(folder);
      // Git for Windows cannot delete paths that are longer than 260 characters. Packages have such paths.
      rmSync(folder, { recursive: true, maxRetries: 5, retryDelay: 200 });
      git('worktree', 'prune');
      git('branch', '--quiet', '-d', branchOf(name));
    } catch (error) {
      write(name, `its folder stays, because it could not be removed: ${error.message}`);
    }
  };

  const ended = (name, code) => {
    const { folder } = lanes.get(name);
    listen();
    lanes.delete(name);
    delete state.steps[name];
    try {
      if (status(name) === 'done') bringIn(name, folder);
      else if (code !== 0)
        failed ||= `The program that builds ${name} ended with an error. See ${join(folder, HOME, 'out.log')}.`;
    } catch (error) {
      failed ||= `${name} could not be brought into ${branch}: ${error.message}`;
      return save();
    }
    // One that only stopped keeps its turn, because it can be in the middle of being brought in.
    if (status(name) !== 'building') giveBack(name);
    save();
  };

  const open = async (change) => {
    const { name } = change;
    opening.add(name);
    const known = state.changes[name];
    write(name, known?.status ? 'goes on in its own folder' : 'starts in its own folder');
    const again = retry && known?.status === 'stuck';
    state.changes[name] = { ...known, status: 'building' };
    state.steps[name] = { change: name, title: 'installs the packages', since: Date.now() };
    save();
    const { folder, why } = await openLane(change, known, prepare);
    if (stopping()) return;
    // The checks install again and send a real problem to the session, so this does not stop anything.
    if (why) write(name, `the packages were not installed: ${why.slice(-300)}`);
    const child = startLane({ name, folder, log, retry: again });
    lanes.set(name, { child, folder });
    child.on('message', (message) => heard(name, message));
    let over = false;
    const end = (code) => {
      if (!over) ended(name, code);
      over = true;
    };
    child.once('exit', end);
    child.once('error', () => end(-1));
  };

  /** Starts changes without waiting for them, so that a stop and the others are heard meanwhile. */
  const openAll = (some) =>
    some.forEach((change) =>
      open(change)
        .catch((error) => (failed ||= `${change.name} could not start: ${error.message}`))
        .finally(() => opening.delete(change.name)),
    );

  const unwatch = await watch(() => {
    const doing = Object.entries(state.steps).map(([name, s]) => `${name}, ${s.title}`);
    state.alarm = `Docker went down or started again at ${stamp()} (${doing.join('; ') || 'no step'}). The build stops after these steps, because one of them may have been the reason. Look at .autobuild/logs first.`;
    write('', `ALARM: ${state.alarm}`);
    save();
  });

  const inPlan = (name) => plan.changes.find((c) => c.name === name);
  try {
    // What was being built goes on first. One of them can have the turn. What waited for the owner goes
    // on when the owner has ticked the task in its folder.
    const goesOn = (name) =>
      status(name) === 'building' ||
      (status(name) === 'owner' && !openTasks(name, laneFolder(name)).owners.length);
    const begun = plan.changes.filter(
      (c) => goesOn(c.name) && !finishedChanges().includes(c.name),
    );
    openAll(begun);
    if (retry)
      for (const c of plan.changes)
        if (status(c.name) === 'stuck') state.changes[c.name].again = true;
    for (;;) {
      listen();
      if (stopping())
        for (const { folder } of lanes.values()) writeFileSync(join(folder, STOP), '');
      else {
        const out = plan.changes
          .map((c) => c.name)
          .filter(
            (name) =>
              (status(name) === 'owner' && !goesOn(name)) ||
              (status(name) === 'stuck' && !state.changes[name].again),
          );
        const running = [...new Set([...lanes.keys(), ...opening])];
        const now = { done: finishedChanges(), out, running };
        openAll(startable(plan.changes, now));
      }
      if (!lanes.size && !opening.size) break;
      await pause(look);
    }
    if (failed) throw new Error(failed);
    if (stopping()) throw new Stopped(state.alarm || 'Stopped, as asked.');

    const finished = finishedChanges();
    const left = state.order.filter((name) => !finished.includes(name));
    for (const name of left)
      if (!['stuck', 'owner'].includes(status(name)))
        state.changes[name] = {
          status: inPlan(name).questions.some((q) => !q.answer.trim()) ? 'asks' : 'waiting',
        };
    const say = (text) => write('last-look', text);
    const { lastLook } = worker({ state, save, say, branch, session, runChecks, wait });
    try {
      if (left.length < state.order.length) await lastLook();
    } catch (error) {
      if (!(error instanceof Stuck)) throw error;
      left.push('the last checks');
      state.needs = `The last checks of the whole result did not pass:\n\n${error.message}`;
    }
    state.end = left.length
      ? `Ended. Not finished: ${left.join(', ')}.`
      : `Ended. All ${state.order.length} changes are finished.`;
    write('', `THE END. ${state.end} See ${REPORT}.`);
  } catch (error) {
    if (!(error instanceof Stopped)) {
      state.end = `Ended because of an error in the script: ${error.message}`;
      write('', `THE END, because of an error in the script: ${error.stack}`);
      throw error;
    }
    state.end = `${error.message} "pnpm autobuild:start" goes on from here.`;
    write('', state.end);
  } finally {
    unwatch();
    state.step = null;
    state.steps = {};
    save();
  }
  return state;
}
