import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newFolder, root } from '../../test/helpers.js';
import { spokeAs, stillRunning } from '../../test/running.js';
import { give, waitFor } from '../../test/scripted-agent/play.js';
import { allPrograms, endPrograms, ProgramTree, thisSystem, withMark } from './programs.js';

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

  it('and nobody gets into the group of a session who only has the number of its agent', async () => {
    const { folder, children, found } = await helpers('stranger');
    await allPrograms();
    // As if the agent had this number, and had ended before Windows was asked to remember what it starts.
    const tree = new ProgramTree(
      // Much later, because macOS knows start times only to about a second.
      { pid: children[0]?.pid ?? 0, startedAfter: Date.now() + 60_000 },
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

  it.skipIf(process.platform !== 'win32')(
    'and the agent is known on Windows, also when the clock of Node is behind',
    async () => {
      const { folder, found } = await helpers('agent');
      const { pid = 0, started = 0 } = found[0] ?? {};
      // As on a computer of GitHub: for Node, the start was over two milliseconds before it began.
      const first = { pid, startedAfter: started - 5, startedBefore: started - 2 };
      const tree = new ProgramTree([], 'the-mark-of-an-agent', () => true, {
        ...{ ...first, heldUntil: Date.now() },
      });
      expect(await tree.follow()).toBe(true);
      // The time of Windows counts from then on.
      expect(tree.traces.first).toMatchObject({
        pid,
        startedAfter: started,
        startedBefore: started,
      });
      expect((await tree.look()).map((program) => program.pid)).toContain(pid);
      await tree.forget();
      give(folder, 'agent may end');
    },
  );

  it.skipIf(process.platform !== 'win32')(
    'and nobody else is, who was started at the same time',
    async () => {
      const folder = newFolder('signs');
      // Somebody else starts it.
      const helper = join(root, 'test/scripted-agent/helper.ts');
      spawn(process.execPath, [helper, folder, 'stranger', 'parent'], {
        ...{ stdio: 'ignore', windowsHide: true },
      });
      const { pid } = await spokeAs(folder, 'stranger');
      const { list } = await allPrograms();
      const started = list.find((program) => program.pid === pid)?.started ?? 0;
      expect(started).toBeGreaterThan(0);
      const first = { pid, startedAfter: started, startedBefore: started, heldUntil: started };
      const tree = new ProgramTree([], 'the-mark-of-nobody', () => false, first);
      expect(await tree.follow()).toBe(false);
      const { list: marked } = await allPrograms('the-mark-of-nobody');
      expect(marked.filter((program) => program.marked)).toEqual([]);
      for (const name of ['the parent of stranger', 'stranger']) give(folder, `${name} may end`);
    },
  );

  it('and a mark is only its own, and no mark is nobody', async () => {
    const folder = newFolder('signs');
    const helper = join(root, 'test/scripted-agent/helper.ts');
    const child = spawn(process.execPath, [helper, folder, 'other', 'child'], {
      ...{ stdio: 'ignore', windowsHide: true },
      env: { ...process.env, OPENSPEC_AUTOBUILD_SESSION: 'the-mark-of-another-run' },
    });
    await waitFor(folder, 'other runs');
    // An agent that could not be opened has no mark. Once that was taken for the mark of everybody.
    for (const mark of ['', 'the-mark', 'mark-of-another-run']) {
      const { list } = await allPrograms(mark);
      expect(list.filter(({ marked }) => marked)).toEqual([]);
      const traces = { system: thisSystem(), mark, programs: [] };
      expect(await ProgramTree.stopLeft(traces)).toEqual([]);
    }
    expect(await stillRunning(folder, 'other')).toBe(true);
    give(folder, 'other may end');
    await new Promise((resolve) => child.once('exit', resolve));
  });

  it.skipIf(process.platform !== 'linux')('and the mark is on what a shell starts', () => {
    // Shells of other systems have another letter for this limit, or none at all.
    const { file, args, env } = withMark('/bin/cat', ['/proc/self/limits'], {}, 'a mark');
    expect(env).toEqual({ OPENSPEC_AUTOBUILD_SESSION: 'a mark' });
    for (const shell of ['/bin/sh', '/bin/bash']) {
      const text = execFileSync(shell, args, { encoding: 'utf8' });
      expect(text).toMatch(/^Max file locks +\d{10,15} +\d{10,15} /m);
    }
    expect(execFileSync(file, args, { encoding: 'utf8' })).toContain('Max file locks');
    expect(() => withMark('/not/there', [], {}, 'x')).toThrow('ENOENT');
  });

  it('and the list knows this program and who started it', async () => {
    const { folder, found } = await helpers('one');
    const { list } = await allPrograms();
    const self = list.find(({ pid }) => pid === process.pid);
    expect(found[0]?.parent).toBe(process.pid);
    expect(self?.parent).toBe(process.ppid);
    // Both can be from the same second, and macOS does not know it better.
    expect(self?.started ?? Infinity).toBeLessThanOrEqual(found[0]?.started ?? 0);
    give(folder, 'one may end');
  });
});
