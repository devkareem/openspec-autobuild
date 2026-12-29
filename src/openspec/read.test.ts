import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { put, sample, versions } from '../../test/helpers.js';
import { Problem } from '../messages/index.js';
import { findOpenSpec, readChanges, type OpenSpec } from './index.js';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** A project with every kind of answer: valid, invalid, incomplete, and unreadable. */
function project(openspec: string): string {
  const folder = sample('three-changes', { openspec });
  const changes = join(folder, 'openspec/changes');
  put(join(changes, 'add-songs/proposal.md'), '## Why\n\nMusic.\n');
  put(join(changes, 'add-broken/.openspec.yaml'), 'schema: nowhere\n');
  return folder;
}

/** The same OpenSpec, but its answer to one question is changed before it is read. */
const changed = (openspec: OpenSpec, question: string, text: (out: string) => string): OpenSpec => ({
  ...openspec,
  run: async (args, folder) => {
    const answer = await openspec.run(args, folder);
    return args[0] === question ? { ...answer, out: text(answer.out) } : answer;
  },
});

describe.each(Object.entries(versions))('the answers of the %s OpenSpec', (_, place) => {
  let folder: string;
  let openspec: OpenSpec;
  const recorded = new Map<string, string>();

  beforeAll(async () => {
    folder = project(place);
    const real = await findOpenSpec(folder);
    for (const args of [
      ['list', '--json'],
      ['status', '--all', '--json'],
      ['validate', '--changes', '--strict', '--json'],
    ])
      recorded.set(args.join(' '), (await real.run(args, folder)).out);
    openspec = {
      ...real,
      run: (args) => {
        const out = recorded.get(args.join(' '));
        if (out === undefined) throw new Error(`Nobody recorded ${args.join(' ')}`);
        return Promise.resolve({ code: 0, out, err: '' });
      },
    };
  });

  it('are read completely', async () => {
    const { project: found, changes } = await readChanges(openspec, folder);
    expect(found).toBe(folder);
    expect(changes.map((c) => [c.name, c.finished, c.planned, c.missing.length])).toEqual([
      ['add-broken', 0, 0, 0],
      ['add-farewell', 1, 2, 0],
      ['add-greeting', 0, 3, 0],
      ['add-songs', 0, 0, 3],
      ['add-weather', 2, 2, 0],
    ]);
    expect(changes.filter((c) => c.faults.length).map((c) => c.name)).toEqual([
      'add-broken',
      'add-songs',
    ]);
  });

  it.each(['list', 'status', 'validate'])('%s: a wrong shape gives a clear error', async (question) => {
    const [, text = ''] = [...recorded].find(([line]) => line.startsWith(question)) ?? [];
    const messages = new Set<string>();
    const attempt = async (what: string, out: string) => {
      try {
        await readChanges(changed(openspec, question, () => out), folder);
      } catch (error) {
        // Whatever is wrong, a person gets a sentence and a next step, and never an error of the code.
        if (!(error instanceof Problem)) throw new Error(what, { cause: error });
        expect(error.next, what).toMatch(/\S/);
        messages.add(error.message);
      }
    };

    // Every single value of the answer, replaced by every other kind of value, or removed.
    const paths: (string | number)[][] = [];
    const collect = (value: Json, path: (string | number)[]) => {
      paths.push(path);
      if (value === null || typeof value !== 'object') return;
      for (const [key, inner] of Object.entries(value))
        collect(inner, [...path, Array.isArray(value) ? Number(key) : key]);
    };
    collect(JSON.parse(text) as Json, []);
    for (const path of paths)
      for (const value of [undefined, null, true, -1, 1.5, 'other', [], {}, [null]] as Json[]) {
        const copy = { whole: JSON.parse(text) as Json };
        const all = ['whole', ...path];
        const last = all.pop() as string;
        const parent = all.reduce<Json>((at, key) => (at as Record<string, Json>)[key] ?? null, copy);
        (parent as Record<string, Json>)[last] = value;
        await attempt(`${path.join('.')} = ${JSON.stringify(value)}`, JSON.stringify(copy.whole));
      }
    expect([...messages].filter((m) => m.includes('in a form that this program does not know')).length)
      .toBeGreaterThan(5);
    for (const message of messages) expect(message).toMatch(/OpenSpec|edited/);
  });

  it('names the version and the place when the shape is wrong', async () => {
    const other = changed(openspec, 'list', (out) => out.replace(/"completedTasks": \d+/, '"completedTasks": "many"'));
    await expect(readChanges(other, folder)).rejects.toThrow(
      `OpenSpec ${openspec.version} answered "npx openspec list --json" in a form that this program does not know: changes[0].completedTasks is not a whole number.`,
    );
  });

  it('shows the first words when the answer is no JSON', async () => {
    const other: OpenSpec = {
      ...openspec,
      run: () => Promise.resolve({ code: 1, out: '', err: '\nError: out of memory\n  at x\n' }),
    };
    await expect(readChanges(other, folder)).rejects.toThrow(/no usable answer.*: Error: out of memory$/);
  });

  it('notices when a change appears while it reads', async () => {
    const other = changed(openspec, 'validate', (out) => out.replace('"add-greeting"', '"add-more"'));
    await expect(readChanges(other, folder)).rejects.toThrow(/edited while they were read/);
  });
});

it.each([
  ['declared', /OpenSpec store in .*elsewhere/],
  ['global_default', /There is no OpenSpec project in/],
  ['implicit', /There is no OpenSpec project in/],
  ['new-kind', /root\.source is "new-kind", which is new/],
])('takes only the changes of the project itself, and not from a root that is "%s"', async (source, message) => {
  const openspec: OpenSpec = {
    ...{ version: '2.4.2', from: 'computer', command: 'openspec' },
    run: () =>
      Promise.resolve({
        ...{ code: 0, err: '' },
        out: JSON.stringify({ changes: [], items: [], root: { path: '/elsewhere', source } }),
      }),
  };
  await expect(readChanges(openspec, '/here')).rejects.toThrow(message);
});
