// A program of its own that wants the same run as others, again and again:
//   contender.ts <steps or claims> <folder of the run> <folder of the project> <log> <seed> <rounds>
// With "steps", the agent in it notes when its session begins and ends. Sometimes the program ends without a
// word in the middle of a session, as after a crash. With "claims", it only takes the run and gives it back,
// which is much faster. It uses the compiled program, as test/follower.ts does.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import type { Agent, Result } from '../src/agent-sessions/contract.ts';
import { random } from './random.ts';

const [what, folder = '', project = '', log = '', seed = '', rounds = ''] = process.argv.slice(2);
const compiled = (name: string) =>
  pathToFileURL(join(import.meta.dirname, '../dist/agent-sessions', name)).href;
const { Run } = (await import(compiled('run.js'))) as typeof import('../src/agent-sessions/run.ts');
const { Store } = (await import(
  compiled('store.js')
)) as typeof import('../src/agent-sessions/store.ts');

const r = random(Number(seed));
const note = (text: string) => {
  appendFileSync(log, `${text}\n`);
};
/** If somebody has the run now, as far as they have said. */
const isBusy = () =>
  readFileSync(log, 'utf8')
    .trimEnd()
    .split('\n')
    .findLast((line) => /^(begin|end|crash)/.test(line))
    ?.startsWith('begin') === true;
const noteError = (error: unknown) => {
  const text = error instanceof Error ? error.message.replace(/\s+/g, ' ') : String(error);
  note(text.includes('already going on') ? 'refused' : `error ${text}`);
};

const agent: Agent = {
  name: 'Contender',
  secrets: {},
  version: () => Promise.resolve('1.0.0'),
  check: () => Promise.reject(new Error('Nobody checks this one.')),
  start: () => {
    const id = `${process.pid}-${r.whole(1e9)}`;
    note(`begin ${id}`);
    const work = async (): Promise<Result> => {
      await sleep(r.whole(40));
      if (r.whole(2) === 0) {
        note(`crash ${id}`);
        process.kill(process.pid, 'SIGKILL');
      }
      note(`end ${id}`);
      return { ok: true, text: id, data: undefined, cost: 1 };
    };
    return {
      ...{ id, traces: { system: '', mark: '', programs: [] }, result: work() },
      ...{ look: () => Promise.resolve(), stop: () => Promise.resolve() },
    };
  },
  continue: () => {
    throw new Error('Each purpose is new, so nobody continues.');
  },
};

async function doStep(round: number): Promise<void> {
  // Mostly all of them come in the moment in which the run gets free. Then they are most in each other's way.
  while (r.whole(200) && isBusy()) await sleep(1);
  // Not the number of this program, because Windows gives that of one that has ended to the next one.
  const step = { purpose: `${seed} ${round}`, prompt: 'x', folder: project };
  const result = await new Run({ agent, folder }).step(step);
  const why = result.outcome === 'paused' ? ` ${result.needsYou.message}` : '';
  note(`${result.outcome} ${process.pid}${why}`);
}

/** Counts in the run, so that it shows when something of it gets lost. */
async function doClaim(round: number): Promise<void> {
  const store = new Store(folder);
  if (!(await store.open())) {
    note('refused');
    return;
  }
  note(`begin ${process.pid}-${round}`);
  const count = Number(store.read('count') ?? 0);
  await sleep(r.whole(3));
  store.write('count', count + 1);
  // The program can end here, and the system lets go of the run then.
  if (r.whole(50) === 0) {
    note(`crash ${process.pid}-${round}`);
    process.kill(process.pid, 'SIGKILL');
  }
  note(`end ${process.pid}-${round}`);
  store.close();
}

note('ready');
while (!existsSync(`${log}.go`)) await sleep(5);
for (let round = 0; round < Number(rounds); round++)
  await (what === 'steps' ? doStep(round) : doClaim(round)).catch(noteError);
