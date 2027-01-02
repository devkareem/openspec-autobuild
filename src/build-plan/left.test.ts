// "clean" after a try of the checks was interrupted. It looks at all projects of a person, so these tests have a home
// folder of their own.
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { newProject } from '../../test/copies.js';
import { put, start } from '../../test/helpers.js';
import { alone } from '../agent-sessions/index.js';
import { Problem } from '../messages/index.js';
import { folderFor } from './known.js';

/** As a start leaves it that was ended by a crash. */
function withLeft() {
  const project = newProject({ 'openspec/config.yaml': 'schema: spec-driven\n' });
  const folder = folderFor(project);
  const copy = join(folder, 'copy-ab12');
  for (const part of [copy, `${copy}-part`]) put(join(part, '.env'), 'DB_PASSWORD=made-up\n');
  put(join(folder, 'known.json'), '{}');
  return { project, folder, copy, isLeft: () => existsSync(copy) || existsSync(`${copy}-part`) };
}

it('removes every copy that was left, also of a project that is gone, and not one that is used', async () => {
  const [mine, gone, used] = [withLeft(), withLeft(), withLeft()];
  rmSync(gone.project, { recursive: true });
  const busy = new Problem('It is used.', 'Wait.');
  await alone(used.folder, busy, async () => {
    const { code, out } = await start(mine.project, ['clean']);
    expect(code).toBe(0);
    for (const copy of [mine.copy, gone.copy]) expect(out).toContain(copy);
    expect(out).toMatch(
      /^A try of checks was interrupted, .*\nThere is nothing else to clean up, because this project has no copy of a run\.\n$/,
    );
    expect([mine.isLeft(), gone.isLeft(), used.isLeft()]).toEqual([false, false, true]);
  });
  // What is known about the checks stays. For an agent, the same is in the JSON.
  expect(existsSync(join(mine.folder, 'known.json'))).toBe(true);
  const { out } = await start(mine.project, ['clean', '--json']);
  expect(JSON.parse(out)).toMatchObject({
    removed: null,
    left: { removed: [used.copy, `${used.copy}-part`], kept: [] },
  });
  expect((await start(mine.project, ['clean'])).out).toMatch(/^There is nothing to clean up,/);
});
