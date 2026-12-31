import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { backToFront, drawStep, PHONE } from '../../site/src/drawing/draw.ts';
import { objects } from '../../site/src/drawing/objects.ts';
import type { Box } from '../../site/src/drawing/shapes.ts';
import { look } from '../../site/src/look.ts';
import type { Step, Thing } from '../../site/src/scenes/format.ts';
import { main } from '../../site/src/scenes/main.ts';
import { words } from '../../site/src/scenes/words.ts';
import { root } from '../helpers.js';

const step = (id: string): Step => {
  const found = main.steps.find((one) => one.id === id);
  if (!found) throw new Error(`There is no step "${id}".`);
  return found;
};
const thing = (at: Step, id: string): Thing => {
  const found = at.things.find((one) => one.id === id);
  if (!found) throw new Error(`"${id}" is not there at the step "${at.id}".`);
  return found;
};
const numbers = (id: string) => {
  const found = words.main.steps.find((one) => one.id === id)?.numbers;
  if (!found) throw new Error(`The step "${id}" has no numbers.`);
  return found;
};

const overlap = (one: Box, two: Box) =>
  one.left < two.right && two.left < one.right && one.top < two.bottom && two.top < one.bottom;

describe('The main scene', () => {
  it('has a picture for each step of the words, in the same order', () => {
    expect(main.steps.map(({ id }) => id)).toEqual(words.main.steps.map(({ id }) => id));
  });

  it.each(main.steps)('$id: every thing has a tile for itself, and stands on the floor', (one) => {
    const taken = new Map<string, Thing>();
    for (const each of one.things) {
      const [x, y] = each.at;
      expect(
        main.floors.some(
          ({ at, size }) => x >= at[0] && y >= at[1] && x < at[0] + size[0] && y < at[1] + size[1],
        ),
        `${each.id} stands on the floor`,
      ).toBe(true);
      const place = `${x},${y},${each.up ?? 0}`;
      expect(taken.get(place)?.id, `${each.id} at ${place}`).toBeUndefined();
      taken.set(place, each);
    }
    // Only a stack of changes and the lamp above it share a tile, and they lie on each other.
    for (const each of one.things)
      for (const other of one.things)
        if (each !== other && String(each.at) === String(other.at))
          expect([each.kind, other.kind]).toContain('lying');
  });

  it.each(main.steps)('$id: each picture shows its things and labels whole', (one) => {
    for (const section of ['whole', 'part'] as const) {
      const { section: shown, labels } = drawStep(main, one, section);
      for (const { text, box } of labels) {
        expect(box.left, text).toBeGreaterThanOrEqual(shown.left);
        expect(box.right, text).toBeLessThanOrEqual(shown.right);
        expect(box.top, text).toBeGreaterThanOrEqual(shown.top);
        expect(box.bottom, text).toBeLessThanOrEqual(shown.bottom);
      }
      for (const [index, first] of labels.entries())
        for (const second of labels.slice(index + 1))
          expect(overlap(first.box, second.box), `${first.text} and ${second.text}`).toBe(false);
    }
    // A phone shows a part of the scene and not all of it, so that the things stay large.
    const { section } = drawStep(main, one, 'part');
    const floor = drawStep(main, one, 'whole').section;
    expect(section.right - section.left).toBeLessThan((floor.right - floor.left) * 0.75);
    expect(PHONE.width / (section.right - section.left)).toBeGreaterThan(0.55);
  });
});

describe('The scene shows what the text says', () => {
  /** The drawing without colors: what is left is what somebody sees who sees no colors. */
  const form = (mark: string) => objects.gate.draw(mark).replace(/class="[^"]*"/g, '');

  it('A failed check', () => {
    const checks = step('checks');
    const [change, closed] = [thing(checks, 'recipes'), thing(checks, 'tests')];
    // The change came through the open gate, and stands in front of the closed one.
    expect(closed.mark).toBe('closed');
    expect(thing(checks, 'types').mark).toBeUndefined();
    expect(change.at).toEqual([closed.at[0] + 1, closed.at[1]]);
    expect(thing(checks, 'types').at).toEqual([change.at[0] + 1, change.at[1]]);
    // It goes back to the session.
    expect(checks.ways).toEqual([
      expect.objectContaining({ from: 'recipes', to: 'builder', carries: 'repair' }),
    ]);
    expect(thing(checks, 'builder').kind).toBe('session');
    // The sign is another form and not only another color, and words say it too.
    expect(form('closed')).not.toBe(form('open'));
    expect(closed.label).toBe('Tests: failed');
    expect(numbers('checks').repairs).toBe(numbers('build').repairs + 1);
  });

  it('A review', () => {
    const review = step('review');
    const [reviewer, builder] = [thing(review, 'reviewer'), thing(review, 'builder')];
    expect(reviewer.kind).toBe('reviewer');
    expect(builder.kind).toBe('session');
    // It uses the running project next to it, and sends a problem to the one who built.
    expect(thing(review, 'running').kind).toBe('browser');
    expect(review.ways).toEqual([
      expect.objectContaining({ from: 'reviewer', to: 'builder', carries: 'problem' }),
    ]);
    // It cannot reach the files: they are behind the wall, and it stands behind glass outside.
    const copy = main.floors.find(({ id }) => id === 'copy');
    if (!copy) throw new Error('There is no floor for the copy.');
    const isInside = ({ at: [x, y] }: Thing) =>
      x >= copy.at[0] &&
      y >= copy.at[1] &&
      x < copy.at[0] + copy.size[0] &&
      y < copy.at[1] + copy.size[1];
    expect(isInside(thing(review, 'copy'))).toBe(true);
    expect(isInside(builder)).toBe(true);
    expect(isInside(reviewer)).toBe(false);
    expect(objects.reviewer.draw()).toContain('class="glass"');
    expect(reviewer.label).toBe('Reviewer: cannot edit');
    const [before, now] = [numbers('checks'), numbers('review')];
    expect(now).toMatchObject({
      reviews: before.reviews + 1,
      found: before.found + 1,
      repairs: before.repairs + 1,
    });
  });

  it.each(main.steps)('$id: what the step is about stands out', (one) => {
    const { svg } = drawStep(main, one, 'whole');
    const drawn = [...svg.matchAll(/<g class="(thing|thing plain)" data-id="([^"]+)"/g)];
    expect(drawn).toHaveLength(one.things.length);
    for (const [, state, id = ''] of drawn)
      expect(state, id).toBe(one.focus.includes(id) ? 'thing' : 'thing plain');
    expect(one.focus.length).toBeGreaterThan(0);
    // Everything that has a label or an arrow is a part of the step.
    for (const { from, to } of one.ways ?? [])
      for (const end of [from, to])
        if (typeof end === 'string') expect(one.things.map(({ id }) => id)).toContain(end);
  });

  it('and plain things have no color of their own', () => {
    for (const theme of [look.light, look.dark])
      for (const material of ['yours', 'builder', 'reviewer', 'paper', 'brick', 'metal'] as const)
        for (const tone of theme[material]) expect(theme.plain).not.toContain(tone);
  });
});

describe('All drawings are our own', () => {
  it('Asking for the source', () => {
    const origins = readFileSync(join(root, 'site/ORIGINS.md'), 'utf8');
    const rows = origins.split('\n').filter((row) => row.startsWith('| `'));
    /** The row that names something, with an origin and a license. */
    const named = (name: string) => rows.find((row) => row.split('|')[1]?.includes(`\`${name}\``));
    for (const kind of Object.keys(objects))
      expect(named(kind), kind).toMatch(/\| Made for this project\s*\| MIT\s*\|$/);

    // Files that are given out as they are, and pictures or fonts anywhere else in site/.
    const files = ['public', 'src', 'checks'].flatMap((folder) =>
      readdirSync(join(root, 'site', folder), { recursive: true, encoding: 'utf8' }).map(
        (name) => `${folder}/${name.replaceAll('\\', '/')}`,
      ),
    );
    const others = files.filter(
      (name) =>
        name.startsWith('public/') ||
        /\.(?:svg|png|jpe?g|webp|avif|gif|woff2?|ttf|otf|mp4)$/.test(name),
    );
    expect(others).toContain('public/icon.svg');
    for (const name of others) expect(named(name), name).toMatch(/^\| `[^|]+\|[^|]+\| \S[^|]+\|/);

    const { devDependencies } = JSON.parse(
      readFileSync(join(root, 'site/package.json'), 'utf8'),
    ) as { devDependencies: Record<string, string> };
    const fonts = Object.keys(devDependencies).filter((name) => /font(?:source|s?\/)/.test(name));
    expect(fonts).toHaveLength(1);
    for (const name of fonts) expect(named(name), name).toMatch(/Open Font License 1\.1\s*\|$/);
  });
});

it('the order from back to front does not depend on the order in the data', () => {
  const { things } = step('back');
  // Things on the same diagonal do not hide each other, so only diagonals and heights are compared.
  const depth = (all: readonly Thing[]) =>
    backToFront(all).map(({ at, up }) => [at[0] + at[1], up ?? 0]);
  expect(depth(things.toReversed())).toEqual(depth(things));
});
