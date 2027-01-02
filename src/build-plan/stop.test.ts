// In a file of its own, because the signal reaches everything that runs in the same program.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { checkedProject, checking, finds, hangs, sampleChecks } from '../../test/checked.js';
import { stillRunning } from '../../test/running.js';
import { waitFor } from '../../test/scripted-agent/play.js';

it('ends the check and removes its copy when a person presses Ctrl+C, and then goes on', async () => {
  const { script, signs } = hangs();
  const { project, names } = checkedProject({ 'hang.mjs': script });
  const { look, folder } = checking(project, [
    finds(...sampleChecks('lint'), { name: 'tests', command: 'node hang.mjs' }),
  ]);
  const looking = look();
  await waitFor(signs, 'helper runs');
  // Nobody can send this to a single program on Windows, so it is only told that it came.
  process.emit('SIGINT');
  await expect(looking).rejects.toThrow('You stopped it. What was tried before is in the plan.');
  expect(await stillRunning(signs, 'helper')).toBe(false);
  expect(readdirSync(folder).filter((name) => name.startsWith('copy-'))).toEqual([]);
  expect(existsSync(join(project, 'openspec/autobuild.yaml'))).toBe(true);
  expect(process.listenerCount('SIGINT')).toBe(0);
  expect(names()).toEqual(['lint']);
});
