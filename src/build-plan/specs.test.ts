import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { versions } from '../../test/helpers.js';
import { planned } from '../../test/planned.js';
import { findOpenSpec, type OpenSpec, type Requirements, type Used } from '../openspec/index.js';
import { needsFromSpecs, readSpecs } from './specs.js';

const at = (name: string, spec = 'lists') => ({ spec, name });
const change = (brings: string[], uses: [Used['how'], string][] = []): Requirements => ({
  brings: brings.map((name) => at(name)),
  uses: uses.map(([how, name]) => ({ ...at(name), how })),
});

it('puts whoever modifies, removes or renames a requirement behind whoever adds it', () => {
  const found = needsFromSpecs(
    new Map([
      ['add', change(['One', 'Two', 'Three', 'Four'])],
      ['more', change(['Five'])],
      ['modify', change([], [['modifies', 'One']])],
      [
        'all',
        change(
          [],
          [
            ['modifies', 'One'],
            ['removes', 'Two'],
            ['renames', 'Five'],
          ],
        ),
      ],
      [
        'many',
        change(
          [],
          ['One', 'Two', 'Three', 'Four'].map((name) => ['removes', name]),
        ),
      ],
      ['nothing', change([], [['modifies', 'It is there already']])],
    ]),
  );
  expect(Object.fromEntries(found)).toEqual({
    ...{ add: [], more: [], nothing: [] },
    modify: [{ change: 'add', why: 'It modifies the requirement "One" that add adds.' }],
    all: [
      {
        change: 'add',
        why: 'It modifies the requirement "One", and removes the requirement "Two" that add adds.',
      },
      { change: 'more', why: 'It renames the requirement "Five" that more adds.' },
    ],
    many: [
      { change: 'add', why: 'It removes the requirements "One", "Two" and 2 more that add adds.' },
    ],
  });
});

it('knows a requirement by its capability, and under its new name', () => {
  const uses = (spec: string): Requirements => ({
    brings: [],
    uses: [{ ...at('Show it', spec), how: 'modifies' }],
  });
  const found = needsFromSpecs(
    new Map([
      // It gives the requirement another name and changes it, so it does not need itself.
      [
        'rename',
        change(
          ['Show it'],
          [
            ['renames', 'See it'],
            ['modifies', 'Show it'],
          ],
        ),
      ],
      ['same', uses('lists')],
      ['other', uses('prices')],
    ]),
  );
  expect(found.get('rename')).toEqual([]);
  expect(found.get('same')).toEqual([
    { change: 'rename', why: 'It modifies the requirement "Show it" that rename adds.' },
  ]);
  expect(found.get('other')).toEqual([]);
});

it('says what is wrong when OpenSpec cannot read something', async () => {
  const changes = { a: { removes: ['x: Old'] }, b: {}, c: {}, d: {}, e: {} };
  const folder = planned(changes);
  const real = await findOpenSpec(folder);
  // The others are still working in the copy when the first one gives up.
  const broken: OpenSpec = {
    ...real,
    run: (args, cwd) =>
      args[1] === 'a'
        ? Promise.resolve({ code: 1, out: '', err: 'Error: The disk is full\n' })
        : real.run(args, cwd),
  };
  await expect(readSpecs(broken, folder, Object.keys(changes))).rejects.toThrow(
    /no usable answer.*: Error: The disk is full$/,
  );
});

it.each(Object.entries(versions))(
  'reads the specs also of a change that OpenSpec itself does not show (%s OpenSpec)',
  async (_, openspec) => {
    const folder = planned(
      { 'Más & 100% more': {}, 'add-b': { tasks: null }, 'add-c': { removes: ['x: Old'] } },
      { openspec },
    );
    writeFileSync(join(folder, 'openspec/changes/add-b/proposal.md'), '## Motivation\n');
    const names = ['Más & 100% more', 'add-b', 'nowhere'];
    const real = await findOpenSpec(folder);
    // Without a word for it, nothing can be touched, and nobody is asked.
    expect(await readSpecs(real, folder, names)).toEqual(new Map());
    const all = await readSpecs(real, folder, [...names, 'add-c']);
    expect(all.get('add-c')?.uses).toEqual([{ spec: 'x', name: 'Old', how: 'removes' }]);
    expect(names.map((name) => all.get(name)?.brings.map((one) => one.name))).toEqual([
      ['Do Más & 100% more'],
      ['Do add-b'],
      undefined,
    ]);
  },
);
