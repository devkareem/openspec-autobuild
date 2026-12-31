import { beforeAll, describe, expect, it } from 'vitest';
import { versions } from '../../test/helpers.js';
import { planned } from '../../test/planned.js';
import { findOpenSpec, readRequirements, type OpenSpec } from './index.js';

/** An OpenSpec that gives this answer to every question. */
const saying = (answer: object): OpenSpec => ({
  ...{ version: '2.4.2', from: 'computer', command: 'openspec' },
  run: () => Promise.resolve({ code: 0, out: JSON.stringify(answer), err: '' }),
});

describe.each(Object.entries(versions))('with the %s OpenSpec', (_, place) => {
  let folder: string;
  let openspec: OpenSpec;
  beforeAll(async () => {
    folder = planned(
      {
        'change-lists': {
          adds: ['lists: Share a list', 'prices: Show a "price" (é)'],
          modifies: ['lists: Make a list'],
          removes: ['lists: Print a list'],
          renames: [['lists: Old name', 'lists: New name']],
        },
        'more & more 100%': {},
      },
      { openspec: place },
    );
    openspec = await findOpenSpec(folder);
  });

  it('knows what a change brings and what it builds on', async () => {
    const { brings, uses } = await readRequirements(openspec, folder, 'change-lists');
    expect(brings).toHaveLength(3);
    expect(brings).toEqual(
      expect.arrayContaining([
        { spec: 'lists', name: 'Share a list' },
        { spec: 'prices', name: 'Show a "price" (é)' },
        { spec: 'lists', name: 'New name' },
      ]),
    );
    expect(uses).toHaveLength(3);
    expect(uses).toEqual(
      expect.arrayContaining([
        { spec: 'lists', name: 'Make a list', how: 'modifies' },
        { spec: 'lists', name: 'Print a list', how: 'removes' },
        { spec: 'lists', name: 'Old name', how: 'renames' },
      ]),
    );
  });

  it('reads a change with an odd name', async () => {
    const { brings } = await readRequirements(openspec, folder, 'more & more 100%');
    expect(brings.map(({ name }) => name)).toEqual(['Do more & more 100%']);
  });

  it('says why a change cannot be read', async () => {
    await expect(readRequirements(openspec, folder, 'nowhere')).rejects.toThrow(
      /^OpenSpec cannot read this project: Change "nowhere" not found/,
    );
  });
});

it.each([
  [{ deltas: 5 }, 'deltas is not a list'],
  [{ deltas: [{ spec: 'a', operation: 'MOVED' }] }, 'the operation "MOVED" of a requirement is new'],
  [{ deltas: [{ spec: 'a', operation: 'ADDED' }] }, 'deltas[0].requirement is not an object'],
  [
    { deltas: [{ spec: 'a', operation: 'RENAMED', rename: { from: 'x' } }] },
    'deltas[0].rename.to is not a text',
  ],
])('does not guess what an unknown form means: %j', async (answer, why) => {
  await expect(readRequirements(saying(answer), '/here', 'x')).rejects.toThrow(
    `OpenSpec 2.4.2 answered "openspec show x --type change --json --deltas-only" in a form that this program does not know: ${why}.`,
  );
});
