import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { copyOf, newProject, refusal } from '../../test/copies.js';
import { newFolder } from '../../test/helpers.js';
import { removeCopy } from './index.js';
import type * as Used from './used.js';
import { placesFromLsof, programsIn } from './used.js';

/** Who answers when the program asks who uses this folder. Without somebody here, the system does. */
const asked = vi.hoisted(() => new Map<string, () => Promise<string[] | undefined>>());
vi.mock('./used.js', async (original) => {
  const real = await original<typeof Used>();
  const programsIn = async (folder: string) =>
    (await asked.get(folder)?.()) ?? real.programsIn(folder);
  return { ...real, programsIn };
});

describe('The copy can be removed', () => {
  it('but not with what somebody saves who comes in at the last moment', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    const left: Promise<unknown>[] = [];
    // Nobody was there when the program asked, and right after that somebody is.
    asked.set(copy.folder, async () => {
      if (left.length) return undefined;
      const save = `setTimeout(() => require('node:fs').writeFileSync('notes.txt', 'late'), 1000); console.log(1)`;
      const visitor = spawn(process.execPath, ['-e', save], { cwd: copy.workIn });
      left.push(once(visitor, 'exit'));
      await once(visitor.stdout, 'data');
      return [];
    });
    const { message } = await refusal(project);
    // On a very slow computer, the program does not wait until it has left.
    expect(message).toMatch(/not committed: notes\.txt\.$|because a program uses it/);
    expect(left).toHaveLength(1);
    await Promise.all(left);
    expect(readFileSync(join(copy.workIn, 'notes.txt'), 'utf8')).toBe('late');
    expect((await refusal(project)).message).toMatch(/files that are not committed: notes\.txt\.$/);
  });

  it('as soon as a program that uses it for a moment has left', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    let times = 0;
    const scanner = () => Promise.resolve(++times % 4 ? ['scanner (1)'] : undefined);
    for (const at of [copy.folder, `${copy.folder}-held`]) asked.set(at, scanner);
    expect(await removeCopy(project)).toEqual({ folder: copy.folder });
    // Before the other name, before the look, and before the name of a part.
    expect(times).toBe(12);
  });
});

it.skipIf(process.platform === 'win32')(
  'names nobody who only stands beside a folder',
  async () => {
    // The tests of somebody else can go on at the same time, so nobody else has this name.
    const folder = newFolder(`work-${randomBytes(6).toString('hex')}`);
    const wait =
      'process.stdin.resume(); process.stdin.on("end", () => process.exit()); console.log(1)';
    const visitor = spawn(process.execPath, ['-e', wait], { cwd: folder });
    await once(visitor.stdout, 'data');
    expect(await programsIn(folder)).toEqual([
      expect.stringMatching(`^\\S+ \\(${visitor.pid ?? 0}\\)$`),
    ]);
    for (const other of [`${folder}-held`, `${folder}/inner`, folder.slice(0, -1)])
      expect(await programsIn(other)).toEqual([]);
    visitor.stdin.end();
    await once(visitor, 'exit');
    expect(await programsIn(folder)).toEqual([]);
  },
);

it('reads where the programs of macOS stand, and what they have open', () => {
  const list =
    'p111\ncnode\nfcwd\nn/work/a b\nftxt\nn/bin/node\nf3\nn*:4001\np222\ncvim\nfcwd\nn/\np333\nc\n';
  expect(placesFromLsof(list)).toEqual([
    { pid: 111, name: 'node', places: ['/work/a b', '/bin/node', '*:4001'] },
    { pid: 222, name: 'vim', places: ['/'] },
    { pid: 333, name: '', places: [] },
  ]);
  expect(placesFromLsof('')).toEqual([]);
});
