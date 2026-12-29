import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { copy, put, root, sample, start, versions } from '../../test/helpers.js';
import type { Scan } from './index.js';

/** One project where every change has something else that matters. It is scanned once. */
function manyCases(openspec: string): string {
  const folder = sample('three-changes', { openspec });
  const changes = join(folder, 'openspec/changes');
  const greeting = (name: string) => {
    copy(join(changes, 'add-greeting'), join(changes, name));
  };
  greeting('without-tasks-file');
  rmSync(join(changes, 'without-tasks-file/tasks.md'));
  greeting('without-any-task');
  put(join(changes, 'without-any-task/tasks.md'), '## 1. Greeting\n\nSomebody should do it.\n');
  greeting('without-schema');
  put(join(changes, 'without-schema/.openspec.yaml'), 'schema: nowhere\n');
  greeting('without-specs');
  rmSync(join(changes, 'without-specs/specs'), { recursive: true });
  put(join(changes, 'without-specs/.openspec.yaml'), 'schema: spec-driven\nskip_specs: true\n');
  copy(join(changes, 'without-specs'), join(changes, 'without-specs-and-tasks'));
  rmSync(join(changes, 'without-specs-and-tasks/tasks.md'));
  put(join(changes, 'only-proposal/proposal.md'), '## Why\n\nMusic.\n');
  put(join(changes, 'area/add-songs/proposal.md'), '## Why\n\nMusic.\n');
  const invalid = join(root, 'test/samples/invalid-change/openspec/changes/add-jokes');
  copy(invalid, join(changes, 'invalid'));
  copy(invalid, join(changes, 'invalid-and-ticked'));
  put(join(changes, 'invalid-and-ticked/tasks.md'), '- [x] 1.1 Done\n');
  return folder;
}

describe.each(Object.entries(versions))('with the %s OpenSpec', (_, openspec) => {
  let answer: Scan;
  const change = (name: string) => answer.changes.find((c) => c.name === name);

  beforeAll(async () => {
    const { code, out } = await start(manyCases(openspec), ['scan', '--json']);
    expect(code).toBe(0);
    answer = JSON.parse(out) as Scan;
  });

  describe('Readiness is explained', () => {
    it('A change without tasks', () => {
      expect(change('without-tasks-file')).toEqual({
        name: 'without-tasks-file',
        state: 'not ready',
        tasks: { finished: 0, planned: 0 },
        reasons: [
          {
            message: 'The file tasks.md is missing.',
            next: 'Let your coding agent write it. This command tells it how: npx openspec instructions tasks --change without-tasks-file',
          },
        ],
      });
    });

    it('An invalid change', () => {
      expect(change('invalid')).toEqual({
        name: 'invalid',
        state: 'not ready',
        tasks: { finished: 0, planned: 1 },
        reasons: [
          {
            message: expect.stringMatching(/"Tell a joke".*scenario/i) as string,
            next: 'Correct it, then check it with: npx openspec validate invalid --strict',
          },
        ],
      });
    });

    it('Every task is ticked', () => {
      const found = change('add-weather');
      expect(found?.state).toBe('built but not proven');
      expect(found?.tasks).toEqual({ finished: 2, planned: 2 });
      expect(found?.reasons.map((r) => r.message)).toEqual([
        'Every task is ticked, but a tick is only a claim.',
      ]);
    });
  });

  it('has nothing to explain for a change that is ready or started', () => {
    expect(change('add-greeting')).toMatchObject({ state: 'ready', reasons: [] });
    expect(change('add-farewell')).toMatchObject({ state: 'started', reasons: [] });
  });

  it('names every missing file, and what the missing file needs itself', () => {
    const { state, reasons } = change('only-proposal') ?? { reasons: [] };
    expect(state).toBe('not ready');
    expect(reasons.map((r) => r.message)).toEqual([
      'There is no file specs/**/*.md yet.',
      'The file design.md is missing.',
      'The file tasks.md is missing.',
      expect.stringContaining('No deltas found') as string,
    ]);
    expect(reasons[0]?.next).toContain('instructions specs --change only-proposal');
  });

  it('does not ask for specs when a change says that it needs none', () => {
    expect(change('without-specs')).toMatchObject({ state: 'ready', reasons: [] });
    const { state, reasons } = change('without-specs-and-tasks') ?? { reasons: [] };
    expect(state).toBe('not ready');
    expect(reasons.map((r) => r.message)).toEqual(['The file tasks.md is missing.']);
  });

  it('asks for tasks when the file has none', () => {
    const { state, reasons } = change('without-any-task') ?? { reasons: [] };
    expect(state).toBe('not ready');
    expect(reasons.map((r) => r.message)).toEqual([expect.stringContaining('no tasks') as string]);
  });

  it('shows an error that validation alone does not see', () => {
    expect(change('without-schema')).toMatchObject({
      state: 'not ready',
      reasons: [
        {
          message: expect.stringContaining("'nowhere'") as string,
          next: 'Correct it, then look again with: npx openspec status --change without-schema',
        },
      ],
    });
  });

  it('says once that a folder only holds other changes', () => {
    const { state, reasons } = change('area') ?? { reasons: [] };
    expect(state).toBe('not ready');
    expect(reasons.map((r) => r.message)).toEqual([
      expect.stringContaining('"area" is not a change') as string,
    ]);
  });

  it('puts an error before ticks, and still counts the ticks', () => {
    expect(change('invalid-and-ticked')).toMatchObject({
      state: 'not ready',
      tasks: { finished: 1, planned: 1 },
    });
  });
});
