// Several programs want the same run at the same time, and some of them end in the middle of a session. All
// of them are real programs, because within one program nobody can come in between.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { soon } from '../../test/clock.js';
import { newFolder, root } from '../../test/helpers.js';
import { random } from '../../test/random.js';
import type { RunRecord } from './records.js';
import { Store } from './store.js';

/** For longer runs by hand: how many, and where to begin. */
const COUNT = Number(process.env.LIVES ?? 2);
const FIRST = Number(process.env.SEED ?? Math.floor(Math.random() * 1e9));

/** Lets several programs do this, and gives back who had the run, in order. */
async function contest(
  what: 'steps' | 'claims',
  seed: number,
  rounds: number,
): Promise<{ run: string; had: string[]; about: string }> {
  const r = random(seed);
  const [run, project] = [join(newFolder('run'), 'sessions'), newFolder()];
  mkdirSync(run);
  const log = join(newFolder('log'), 'log.txt');
  writeFileSync(log, '');
  const lines = () => readFileSync(log, 'utf8').split('\n').filter(Boolean);
  const several = 3 + r.whole(3);
  let later = 10;
  const start = async (): Promise<void> => {
    const program = join(root, 'test/contender.ts');
    const args = [program, what, run, project, log, String(r.whole(1e9)), String(rounds)];
    const child = spawn(process.execPath, args, { stdio: 'inherit', windowsHide: true });
    const how = await new Promise((resolve) => {
      child.once('exit', (code, signal) => {
        resolve(signal ?? code);
      });
    });
    // A new one comes for each that ended in the middle, as when a person starts the run again.
    if (how !== 0 && later-- > 0) await start();
  };
  const all = Array.from({ length: several }, start);
  while (lines().filter((line) => line === 'ready').length < several) await soon();
  writeFileSync(`${log}.go`, '');
  await Promise.all(all);

  const about = `seed ${seed}:\n${lines().slice(0, 500).join('\n')}`;
  let now: string | undefined;
  const had: string[] = [];
  for (const line of lines()) {
    const [event = '', id = ''] = line.split(' ');
    if (!/^(ready|begin|end|crash|done|refused)$/.test(event)) throw new Error(`${line}\n${about}`);
    if (event === 'begin') {
      if (now) throw new Error(`${id} got the run while ${now} had it.\n${about}`);
      now = id;
      had.push(id);
    } else if (event === 'end' || event === 'crash') now = undefined;
  }
  // They never stop each other all at once: somebody always gets a run that is free.
  expect(had.length, about).toBeGreaterThan(0);
  return { run, had, about };
}

describe('Every session is recorded', () => {
  it('whoever wants the run at the same time, and whoever ends in the middle', async () => {
    for (let i = 0; i < COUNT; i++) {
      const { run, had, about } = await contest('steps', FIRST + i, 8);
      const text = readFileSync(join(run, 'sessions.json'), 'utf8');
      const { sessions } = JSON.parse(text) as RunRecord;
      expect(
        sessions.map(({ id }) => id),
        about,
      ).toEqual(had);
      expect(sessions.map(({ number }) => number)).toEqual(had.map((_, i) => i + 1));
    }
  });

  it('and nobody ever gets a run that another program has', async () => {
    for (let i = 0; i < COUNT; i++) {
      const { run, had, about } = await contest('claims', FIRST + i, 60);
      const store = new Store(run);
      await store.open();
      expect(store.read('count'), about).toBe(had.length);
      store.close();
    }
  });
});
