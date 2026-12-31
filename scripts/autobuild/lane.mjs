// Builds one change in the current folder, which is a folder and a branch of its own.
// The coordinator starts one such program for each change that is built at the same time.
import { appendFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { command, git, openTasks, privateNames, runChecks as realChecks } from './checks.mjs';
import { nobodyElse, restUntil, stamp, STOP, Stopped, Stuck, worker } from './change.mjs';
import { session as realSession } from './claude.mjs';
import { branchOf, HOME, limits } from './config.mjs';
import { readState, writeState } from './files.mjs';

async function archiveChange(name) {
  const { ok, out } = await command(`pnpm exec openspec archive ${name} --yes`, { minutes: 5 });
  if (!ok || existsSync(`openspec/changes/${name}`))
    throw new Stuck(`OpenSpec could not archive the change:\n${out.slice(-1500)}`);
  const valid = await command('pnpm specs', { minutes: 5 });
  if (!valid.ok)
    throw new Stuck(`The specs are not valid after archiving:\n${valid.out.slice(-1500)}`);
}

/** Writes a line into every log, with the time and the change. */
export const sayInto = (logs) => (name, text) => {
  const line = `${stamp()}  ${name ? `[${name}] ` : ''}${text}`;
  console.log(line);
  for (const log of logs) appendFileSync(log, `${line}\n`);
};

export async function runLane({
  name,
  log = '',
  retry = false,
  turn = nobodyElse,
  session = realSession,
  runChecks = realChecks,
  archive = archiveChange,
  wait = restUntil,
  copy,
}) {
  mkdirSync(join(HOME, 'logs'), { recursive: true });
  rmSync(STOP, { force: true });
  const state = readState();
  Object.assign(state, { needs: '', step: null, end: '' });
  const save = () => writeState(state);
  const write = sayInto([join(HOME, 'run.log'), log].filter(Boolean));
  const say = (text) => write(name, text);
  privateNames();
  const branch = branchOf(name);
  if (git('rev-parse', '--abbrev-ref', 'HEAD') !== branch)
    throw new Error(`This folder has to be on the branch ${branch}.`);
  const tools = { session, runChecks, archive, wait, turn, copy };
  const { build, putAside, stopIfAsked } = worker({ state, save, say, branch, ...tools });
  try {
    if (retry && state.changes[name]?.status === 'stuck')
      state.changes[name].tries = limits.tries - 1;
    while (state.changes[name]?.status !== 'done') {
      stopIfAsked();
      const s = state.changes[name];
      if (s?.status === 'owner' && openTasks(name).owners.length) break;
      if (s?.status === 'stuck') {
        if (s.tries >= limits.tries) break;
        const { why, kept, tries, started, problems, costs, talks } = s;
        // When the owner starts it again, it gets the whole time again.
        const spent = retry ? {} : s.spent;
        state.changes[name] = { why, kept, tries, started, problems, costs, talks, spent };
      }
      try {
        await build(name);
      } catch (error) {
        if (!(error instanceof Stuck)) throw error;
        putAside(name, error);
      }
    }
  } catch (error) {
    state.end = error.message;
    say(error instanceof Stopped ? error.message : `ERROR in the script: ${error.stack}`);
    if (!(error instanceof Stopped)) throw error;
  } finally {
    state.step = null;
    save();
  }
  return state;
}
