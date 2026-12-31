// Draws random scenes and compares the order of the renderer with what really hides what. That is worked out
// here in another way: two things are compared as blocks in space, one pair after the other.
//
//   SEED=17 LIVES=1 pnpm exec vitest run test/site/order.random.test.ts    repeats one scene
//   LIVES=200000 pnpm exec vitest run test/site/order.random.test.ts       plays many
import { expect, it } from 'vitest';
import { backToFront } from '../../site/src/drawing/draw.ts';
import { place } from '../../site/src/drawing/shapes.ts';
import type { Tile } from '../../site/src/scenes/format.ts';
import { random } from '../random.js';

const COUNT = Number(process.env.LIVES ?? 3000);
const FIRST = Number(process.env.SEED ?? Math.floor(Math.random() * 1e9));

interface Block {
  id: number;
  at: Tile;
  up: number;
  high: number;
}

/** Blocks on whole tiles, some of them on top of each other. */
function scene(seed: number): Block[] {
  const { whole, next } = random(seed);
  const wide = 1 + whole(8);
  const tops = new Map<string, number>();
  const blocks: Block[] = [];
  for (let id = 0; id < 2 + whole(30); id++) {
    const at: Tile = [whole(wide) - whole(4), whole(wide) - whole(4)];
    const below = tops.get(String(at)) ?? 0;
    // Something can also hang in the air, as the lamp does.
    const up = below + (next() < 0.2 ? 1 + whole(60) : 0);
    const high = 1 + whole(130);
    tops.set(String(at), up + high);
    blocks.push({ id, at, up, high });
  }
  // The data of a scene has no order that means something.
  return blocks
    .map((block) => ({ block, key: next() }))
    .sort((one, two) => one.key - two.key)
    .map(({ block }) => block);
}

/** If two blocks cover the same spot of the picture. A block is a hexagon there: two corners and four slants. */
function meet(one: Block, two: Block): boolean {
  const shadow = ({ at: [x, y], up, high }: Block) => {
    const [top, bottom] = [place(x, y, up + high), place(x + 1, y + 1, up)];
    // How far it reaches in the three directions in which its edges run.
    return [
      [place(x, y + 1).x, place(x + 1, y).x],
      [top.y - top.x / 2, bottom.y - bottom.x / 2],
      [top.y + top.x / 2, bottom.y + bottom.x / 2],
    ] as const;
  };
  const [a, b] = [shadow(one), shadow(two)];
  return a.every(([from, to], index) => {
    const [start = 0, end = 0] = b[index] ?? [];
    return from < end - 1e-6 && start < to - 1e-6;
  });
}

/** If the first block is behind or below the second one in space, so that the second one hides it. */
const isBehind = (one: Block, two: Block) =>
  one.at[0] + 1 <= two.at[0] ||
  one.at[1] + 1 <= two.at[1] ||
  (String(one.at) === String(two.at) && one.up + one.high <= two.up);

it(`the order from back to front is right in random scenes (SEED=${FIRST})`, () => {
  let pairs = 0;
  for (let seed = FIRST; seed < FIRST + COUNT; seed++) {
    const order = backToFront(scene(seed));
    for (const [index, first] of order.entries())
      for (const second of order.slice(index + 1)) {
        if (!meet(first, second)) continue;
        pairs++;
        if (!isBehind(first, second) || isBehind(second, first))
          expect.fail(
            `SEED=${seed} LIVES=1: ${JSON.stringify(first)} was drawn before ${JSON.stringify(second)}, which it hides.`,
          );
      }
  }
  // Without pairs that meet, nothing was tested.
  expect(pairs).toBeGreaterThan(COUNT);
});
