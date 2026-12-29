import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newFolder, put, sample, start, versions } from '../../test/helpers.js';
import type { Scan } from './index.js';

const names = (out: string) => (JSON.parse(out) as Scan).changes.map((c) => c.name);

describe('Unfinished changes are listed', () => {
  it.each(Object.entries(versions))('Several changes (%s OpenSpec)', async (_, openspec) => {
    const { code, out, err } = await start(sample('three-changes', { openspec }), ['scan']);
    expect(err).toBe('');
    expect(code).toBe(0);
    expect(out).toContain('3 changes are not finished:');
    expect(out).toMatch(/^add-farewell +started +1 of 2 tasks$/m);
    expect(out).toMatch(/^add-greeting +ready +0 of 3 tasks$/m);
    expect(out).toMatch(/^add-weather +built but not proven +2 of 2 tasks$/m);
    expect(out).not.toMatch(/add-start|add-name|archive/);
  });

  it.each(['all-archived', 'empty'] as const)('Nothing left (%s)', async (name) => {
    const folder = sample(name);
    const [text, json] = await Promise.all([
      start(folder, ['scan']),
      start(folder, ['scan', '--json']),
    ]);
    expect(text).toMatchObject({ code: 0, err: '' });
    expect(text.out).toContain('Nothing is left to build.');
    expect(json).toMatchObject({ code: 0, err: '' });
    expect(names(json.out)).toEqual([]);
  });

  it('works from a folder below the project, and without the word "scan"', async () => {
    const folder = sample('three-changes');
    const below = join(folder, 'src', 'deep');
    mkdirSync(below, { recursive: true });
    const { out } = await start(below, ['--json']);
    expect(JSON.parse(out)).toMatchObject({ project: folder });
    expect(names(out)).toEqual(['add-farewell', 'add-greeting', 'add-weather']);
  });

  it('works with odd names of folders and changes', async () => {
    const folder = sample('three-changes', { folder: newFolder("It's (é) 計画 & 100% ^x") });
    put(
      join(folder, 'openspec/changes/Más & 100% more/tasks.md'),
      '- [x] 1.1 One\n- [ ] 1.2 Two\n',
    );
    put(join(folder, 'openspec/changes/.draft/tasks.md'), '- [ ] 1.1 Hidden from OpenSpec\n');
    put(join(folder, 'openspec/changes/notes.md'), 'Not a change\n');
    const { code, out } = await start(folder, ['scan', '--json']);
    expect(code).toBe(0);
    const { project, changes } = JSON.parse(out) as Scan;
    expect(project).toBe(folder);
    expect(changes.map((c) => c.name)).toEqual([
      'Más & 100% more',
      'add-farewell',
      'add-greeting',
      'add-weather',
    ]);
    expect(changes[0]).toMatchObject({ state: 'not ready', tasks: { finished: 1, planned: 2 } });
  });
});
