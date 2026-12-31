// What several programs do with a lock at the same time is in claim.random.test.ts.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { soon } from '../../test/clock.js';
import { newFolder, root } from '../../test/helpers.js';
import { acting } from '../../test/reviewer.js';
import { Lock } from './lock.js';
import { Run } from './run.js';

describe('A file that only one can hold', () => {
  it('is free again when the first one lets go of it, and is always empty', async () => {
    const folder = newFolder();
    const file = join(folder, 'run.lock');
    const [first, second] = [new Lock(file), new Lock(file)];
    expect(await first.take()).toBe(true);
    expect(await second.take()).toBe(false);
    first.release();
    expect(await second.take()).toBe(true);
    expect(readdirSync(folder)).toEqual(['run.lock']);
    second.release();
    expect(readFileSync(file, 'utf8')).toBe('');
  });

  it('and somebody who comes a moment too early still gets it', async () => {
    const file = join(newFolder(), 'run.lock');
    const [first, second] = [new Lock(file), new Lock(file)];
    await first.take();
    const taken = second.take();
    await soon();
    first.release();
    expect(await taken).toBe(true);
    second.release();
  });

  it('whatever Node cleans up, and without a warning for programmers', () => {
    const module = pathToFileURL(join(root, 'dist/agent-sessions/lock.js')).href;
    const file = join(newFolder(), 'run.lock');
    const code = `
      const { Lock } = await import(${JSON.stringify(module)});
      const take = () => new Lock(${JSON.stringify(file)}).take();
      const first = await take();
      await new Promise((resolve) => setTimeout(resolve, 10));
      gc();
      await new Promise((resolve) => setTimeout(resolve, 10));
      gc();
      console.log(first, await take());
      process.emitWarning('others still can');`;
    const args = ['--expose-gc', '--input-type=module', '-e', code];
    const { stdout, stderr } = spawnSync(process.execPath, args, { encoding: 'utf8' });
    expect(stdout.trim()).toBe('true false');
    expect(stderr).toContain('others still can');
    expect(stderr).not.toContain('SQLite');
  });

  it('or nobody works on the run, and the person learns why', async () => {
    const agent = acting(() => {
      throw new Error('Nobody may start.');
    });
    const wrong = [
      (file: string) => {
        writeFileSync(file, 'something else'.repeat(100));
      },
      (file: string) => {
        mkdirSync(file);
      },
    ];
    for (const change of wrong) {
      const folder = newFolder('run');
      const file = join(folder, 'run.lock');
      change(file);
      const run = new Run({ agent, folder });
      await expect(
        run.step({ purpose: 'build', prompt: 'x', folder: newFolder() }),
      ).rejects.toMatchObject({
        ...{
          name: 'Problem',
          message: expect.stringContaining(`${file} cannot be locked`) as string,
        },
        next: expect.stringContaining('Choose a folder') as string,
      });
      expect(readdirSync(folder)).toEqual(['run.lock']);
    }
  });
});
