// What several programs do with it at the same time is in claim.random.test.ts.
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, toNamespacedPath } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { soon } from '../../test/clock.js';
import { git, newFolder, put, root } from '../../test/helpers.js';
import { acting, project, review } from '../../test/reviewer.js';
import { Run } from './run.js';
import { Store } from './store.js';

describe('What a run has to know itself', () => {
  it('belongs to one program until it lets go of it', async () => {
    const folder = newFolder();
    const [first, second] = [new Store(folder), new Store(folder)];
    expect(await first.open()).toBe(true);
    first.write('a', { text: 'é 計 "x"\n', list: [1, null] });
    first.write('b', 'gone soon');
    expect(await second.open()).toBe(false);
    expect(() => second.read('a')).toThrow('does not have the run');
    first.write('b');
    first.close();
    expect(await second.open()).toBe(true);
    expect(second.read('a')).toEqual({ text: 'é 計 "x"\n', list: [1, null] });
    expect([second.read('b'), second.read('never')]).toEqual([undefined, undefined]);
    second.close();
    expect(readdirSync(folder)).toEqual(['run.db']);
  });

  it('and somebody who comes a moment too early still gets it', async () => {
    const folder = newFolder();
    const [first, second] = [new Store(folder), new Store(folder)];
    await first.open();
    const opened = second.open();
    await soon();
    first.close();
    expect(await opened).toBe(true);
    second.close();
  });

  it('and when somebody keeps the file from being written at the start, it waits for that', async () => {
    const folder = newFolder();
    const file = join(folder, 'run.db');
    const store = new Store(folder);
    await store.open();
    store.write('a', 1);
    store.close();
    chmodSync(file, 0o444);
    const opened = store.open();
    let isOpen = false;
    void opened.then(() => (isOpen = true));
    for (let i = 0; i < 30; i++) await soon();
    expect(isOpen).toBe(false);
    chmodSync(file, 0o644);
    expect(await opened).toBe(true);
    store.write('a', 2);
    expect(store.read('a')).toBe(2);
    store.close();
    // As a scanner or a backup does it on Windows.
    if (process.platform !== 'win32') return;
    const code = `$h = [IO.File]::Open('${file}', 'Open', 'Read', 'Read'); 'held'; Start-Sleep 2; $h.Close()`;
    const reader = spawn('powershell', ['-NoProfile', '-Command', code], { windowsHide: true });
    await new Promise((resolve) => reader.stdout.once('data', resolve));
    expect(await store.open()).toBe(true);
    store.write('a', 3);
    expect(store.read('a')).toBe(3);
    store.close();
  });

  it('whatever Node cleans up, and without a warning for programmers', () => {
    const module = pathToFileURL(join(root, 'dist/agent-sessions/store.js')).href;
    const code = `
      const { Store } = await import(${JSON.stringify(module)});
      const open = () => new Store(${JSON.stringify(newFolder())}).open();
      const first = await open();
      await new Promise((resolve) => setTimeout(resolve, 10));
      gc();
      await new Promise((resolve) => setTimeout(resolve, 10));
      gc();
      console.log(first, await open());
      process.emitWarning('others still can');`;
    const args = ['--expose-gc', '--input-type=module', '-e', code];
    const { stdout, stderr } = spawnSync(process.execPath, args, { encoding: 'utf8' });
    expect(stdout.trim()).toBe('true false');
    expect(stderr).toContain('others still can');
    expect(stderr).not.toContain('SQLite');
  });

  it('also in a folder with a very long path', async () => {
    const folder = join(newFolder(), 'l'.repeat(100), 'm'.repeat(100), 'n'.repeat(60));
    mkdirSync(toNamespacedPath(folder), { recursive: true });
    const run = new Run({ agent: acting(() => undefined), folder });
    const step = { purpose: 'build', prompt: 'x', folder: newFolder() };
    expect(await run.step(step)).toMatchObject({ outcome: 'done' });
    expect(new Run({ agent: acting(() => undefined), folder }).cost).toBe(1);
  });

  it.skipIf(process.platform === 'win32')('and only the person may read any of it', async () => {
    const run = join(newFolder('run'), 'sessions');
    /** Every file and folder of the run that others may use in any way. */
    const open = () =>
      ['.', ...readdirSync(run, { recursive: true }).map(String)].filter(
        (name) => (lstatSync(join(run, name)).mode & 0o077) !== 0,
      );
    let during: string[] | undefined;
    const { setAside } = await review(
      project(),
      (folder) => {
        put(join(folder, 'both.txt'), 'changed');
        git(folder, 'add', 'both.txt');
        during = open();
        // While it works, SQLite has a second file, with what was there before.
        expect(readdirSync(run)).toContain('run.db-journal');
      },
      { folder: run },
    );
    expect(setAside).toContain('both.txt');
    expect([during, open()]).toEqual([[], []]);
  });

  it('or nobody works on the run, and the person learns why', async () => {
    const agent = acting(() => {
      throw new Error('Nobody may start.');
    });
    const wrong: [string, (file: string) => void][] = [
      [
        'cannot be read',
        (file) => {
          writeFileSync(file, 'something else'.repeat(100));
        },
      ],
      [
        'cannot be opened',
        (file) => {
          mkdirSync(file);
        },
      ],
    ];
    for (const [why, change] of wrong) {
      const folder = newFolder('run');
      const file = join(folder, 'run.db');
      change(file);
      const run = new Run({ agent, folder });
      await expect(
        run.step({ purpose: 'build', prompt: 'x', folder: newFolder() }),
      ).rejects.toMatchObject({
        ...{ name: 'Problem', message: expect.stringContaining(`${file} ${why}`) as string },
      });
      expect(readdirSync(folder)).toEqual(['run.db']);
    }
  });

  it('and what others read is only a copy', async () => {
    const folder = join(newFolder('run'), 'sessions');
    const run = () => new Run({ agent: acting(() => undefined), folder });
    const step = { purpose: 'build', prompt: 'x', folder: newFolder() };
    await run().step(step);
    // Whatever somebody does to it, the run goes on with what it knows itself.
    const file = join(folder, 'sessions.json');
    writeFileSync(file, readFileSync(file, 'utf8').replace(',', ''));
    expect(() => run().record).toThrow(`The file ${file} cannot be read: `);
    expect(await run().step(step)).toMatchObject({ outcome: 'done', session: 2 });
    expect(run().record.sessions).toHaveLength(2);
  });
});
