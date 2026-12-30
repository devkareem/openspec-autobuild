import { spawn, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newFolder, root } from '../../test/helpers.js';
import { stillRunning } from '../../test/running.js';
import { give, waitFor } from '../../test/scripted-agent/play.js';
import {
  allPrograms,
  endPrograms,
  isStillRunning,
  prepareToFollow,
  ProgramTree,
  thisProgram,
} from './programs.js';

/** Programs that this test starts. They end when it lets them, or by themselves after some minutes. */
async function helpers(...names: string[]) {
  const folder = newFolder('signs');
  const children: ChildProcess[] = names.map((name) =>
    spawn(process.execPath, [join(root, 'test/scripted-agent/helper.ts'), folder, name, 'child'], {
      ...{ stdio: 'ignore', windowsHide: true },
    }),
  );
  await Promise.all(names.map((name) => waitFor(folder, `${name} runs`)));
  const { list } = await allPrograms();
  const found = children.map(({ pid }) => {
    const program = list.find((p) => p.pid === pid);
    if (!program) throw new Error(`Nobody listed ${String(pid)}.`);
    return program;
  });
  return { folder, children, found };
}

describe('Programs are ended by their own number', () => {
  it('only when it is still the same program, also when others have just ended', async () => {
    const { folder, children, found } = await helpers('wanted', 'stranger', 'gone');
    const [wanted, stranger, gone] = found;
    if (!wanted || !stranger || !gone) throw new Error('Not all of them started.');
    const ended = new Promise((resolve) => children[2]?.once('exit', resolve));
    give(folder, 'gone may end');
    await ended;

    // As if the number had been given to the stranger after somebody else had it. The last one of the
    // list does not exist any more, and once that made the whole call fail.
    const past = { ...stranger, started: stranger.started - 5000 };
    const before = Date.now();
    const { list, asked } = await endPrograms([wanted, past, gone]);
    const after = Date.now();
    expect(await stillRunning(folder, 'wanted')).toBe(false);
    expect(await stillRunning(folder, 'stranger')).toBe(true);
    // The list is from after that.
    expect(list.some(({ pid, started }) => pid === wanted.pid && started === wanted.started)).toBe(
      false,
    );
    expect(list.some(({ pid }) => pid === stranger.pid)).toBe(true);
    expect(asked).toBeGreaterThanOrEqual(before);
    expect(asked).toBeLessThanOrEqual(after);
    give(folder, 'stranger may end');
  });

  it('and one that needed long to start is still the same one', async () => {
    const own = thisProgram();
    const { list } = await allPrograms();
    expect(isStillRunning(own, list)).toBe(true);
    const self = list.find(({ pid }) => pid === process.pid);
    if (!self) throw new Error('This program is not in the list.');
    const others = list.filter(({ pid }) => pid !== process.pid);
    expect(isStillRunning(own, others)).toBe(false);
    // Somebody else has the number now.
    expect(isStillRunning(own, [...others, { ...self, started: Date.now() + 1 }])).toBe(false);
    // On a busy computer, much time can pass before a program can look at the clock for the first time.
    // Linux tells a program its exact start time, so there this cannot be a question.
    const early = { ...self, started: self.started - 60_000 };
    expect(isStillRunning(own, [...others, early])).toBe(process.platform !== 'linux');
  });

  it('and nobody gets into the group of a session who only has the number of its agent', async () => {
    const { folder, children, found } = await helpers('stranger');
    await prepareToFollow();
    // As if the agent had this number, and had ended before Windows was asked to remember what it starts.
    const tree = new ProgramTree(
      { pid: children[0]?.pid ?? 0, startedAfter: Date.now() },
      'made-up-mark',
      () => false,
    );
    await tree.follow();
    expect(await tree.look()).toEqual([]);
    expect(await tree.stop()).toEqual({ found: [], left: [] });
    expect(await stillRunning(folder, 'stranger')).toBe(true);
    expect(found).toHaveLength(1);
    await tree.forget();
    give(folder, 'stranger may end');
  });

  it('and the list knows this program and who started it', async () => {
    const { folder, found } = await helpers('one');
    const { list } = await allPrograms();
    const self = list.find(({ pid }) => pid === process.pid);
    expect(found[0]?.parent).toBe(process.pid);
    expect(self?.parent).toBe(process.ppid);
    expect(self?.started ?? Infinity).toBeLessThan(found[0]?.started ?? 0);
    give(folder, 'one may end');
  });
});
