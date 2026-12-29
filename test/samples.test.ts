import { describe, expect, it } from 'vitest';
import { run } from '../src/programs/index.js';
import { sample, versions, type Sample } from './helpers.js';

// The samples are only useful when OpenSpec itself sees in them what their names say.
describe.each(Object.entries(versions))('the samples, seen by the %s OpenSpec', (_, openspec) => {
  const ask = async (name: Sample, ...args: string[]) => {
    const { out } = await run(
      process.execPath,
      ['node_modules/@fission-ai/openspec/start.js', ...args, '--json'],
      { cwd: sample(name, { openspec, commit: false }) },
    );
    return JSON.parse(out) as {
      changes: { name: string; status: string; archived: boolean }[];
      items: { id: string; valid: boolean }[];
    };
  };
  const changes = async (name: Sample) =>
    (await ask(name, 'list', '--all')).changes
      .map((c) => `${c.name}: ${c.archived ? 'archived' : c.status}`)
      .sort();
  const validity = async (name: Sample) =>
    (await ask(name, 'validate', '--changes', '--strict')).items.map((i) => `${i.id}: ${i.valid}`);

  it('empty has no change at all', async () => {
    expect(await changes('empty')).toEqual([]);
  });

  it('three-changes has three valid ones and two archived ones', async () => {
    expect(await changes('three-changes')).toEqual([
      '2026-01-05-add-start: archived',
      '2026-01-12-add-name: archived',
      'add-farewell: in-progress',
      'add-greeting: in-progress',
      'add-weather: complete',
    ]);
    expect(await validity('three-changes')).toEqual([
      'add-farewell: true',
      'add-greeting: true',
      'add-weather: true',
    ]);
  });

  it('invalid-change has one with an error', async () => {
    expect(await changes('invalid-change')).toEqual(['add-jokes: in-progress']);
    expect(await validity('invalid-change')).toEqual(['add-jokes: false']);
  });

  it('all-archived has only archived ones', async () => {
    expect(await changes('all-archived')).toEqual([
      '2026-01-05-add-start: archived',
      '2026-01-12-add-name: archived',
    ]);
  });
});
