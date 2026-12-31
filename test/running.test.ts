import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import { newFolder } from './helpers.js';
import { spokeAs } from './running.js';
import { give } from './scripted-agent/play.js';

// Without this, a test could take a program for ended because it does not know its number yet.
describe('What a program of a test says about itself', () => {
  it('is only read when it is complete', async () => {
    const folder = newFolder();
    const file = join(folder, 'server runs.sign');
    writeFileSync(file, '');
    const answer = spokeAs(folder, 'server');
    await sleep(100);
    appendFileSync(file, '12');
    await sleep(100);
    appendFileSync(file, '34 5678\n');
    expect(await answer).toEqual({ pid: 1234, at: 5678 });
  });

  it('is never made up', async () => {
    const folder = newFolder();
    give(folder, 'server runs');
    await expect(spokeAs(folder, 'server')).rejects.toThrow('server said ""');
  });
});
