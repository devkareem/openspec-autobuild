// Turns one step of a scene into a still picture, as SVG.
import type { Floor, Scene, Side, Step, Thing, Tile, Traveler, Way } from '../scenes/format.ts';
import { objects } from './objects.ts';
import {
  HALF,
  line,
  pair,
  place,
  QUESTION,
  shape,
  short,
  sign,
  type Box,
  type Point,
} from './shapes.ts';
import { widthOf } from './text.ts';

/** The whole floor for a wide screen, or for a phone only the part around the things of the step. */
export type Section = 'whole' | 'part';

export interface Picture {
  svg: string;
  /** The part of the scene that is shown. */
  section: Box;
  /** Where the labels are, for the tests. */
  labels: { text: string; box: Box }[];
}

/**
 * From back to front. Each thing has one whole tile for itself, so its place on the floor and its height
 * decide: what is further to the front hides what is behind it, and what lies higher hides what is below.
 */
export const backToFront = <T extends Pick<Thing, 'at' | 'up'>>(things: readonly T[]): T[] =>
  things.toSorted(
    (one, two) => one.at[0] + one.at[1] - two.at[0] - two.at[1] || (one.up ?? 0) - (two.up ?? 0),
  );

const middle = ([x, y]: Tile, up = 0) => place(x + 0.5, y + 0.5, up);
const highOf = ({ kind }: Thing) => objects[kind].high;

const around = (boxes: readonly Box[]): Box => ({
  left: Math.min(...boxes.map(({ left }) => left)),
  top: Math.min(...boxes.map(({ top }) => top)),
  right: Math.max(...boxes.map(({ right }) => right)),
  bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
});

const wider = ({ left, top, right, bottom }: Box, by: number): Box => ({
  left: left - by,
  top: top - by,
  right: right + by,
  bottom: bottom + by,
});

/** The space that a thing takes on the picture. */
function boxOf(thing: Thing): Box {
  const { x, y } = middle(thing.at, thing.up);
  return { left: x - HALF, right: x + HALF, top: y - highOf(thing), bottom: y + HALF / 2 };
}

const FLOOR = 9;

function drawFloor({ at: [x, y], size: [w, d] }: Floor): string {
  const corner = (u: number, v: number, h = 0) => place(x + u, y + v, h);
  let grid = '';
  for (let u = 1; u < w; u++) grid += `M${pair(corner(u, 0))}L${pair(corner(u, d))}`;
  for (let v = 1; v < d; v++) grid += `M${pair(corner(0, v))}L${pair(corner(w, v))}`;
  return (
    shape([corner(0, 0), corner(w, 0), corner(w, d), corner(0, d)], 'mat1') +
    shape([corner(0, d), corner(w, d), corner(w, d, -FLOOR), corner(0, d, -FLOOR)], 'mat2') +
    shape([corner(w, d), corner(w, 0), corner(w, 0, -FLOOR), corner(w, d, -FLOOR)], 'mat3') +
    line(grid, 'grid')
  );
}

function boxOfFloor({ at: [x, y], size: [w, d] }: Floor): Box {
  return {
    left: place(x, y + d).x,
    right: place(x + w, y).x,
    top: place(x, y).y,
    bottom: place(x + w, y + d).y + FLOOR,
  };
}

const SHAPES: Record<Traveler, (at: Point) => string> = {
  problem: (at) => sign(at, 'problem', 12),
  question: ({ x, y }) =>
    `<path class="paper1" d="M${pair({ x: x - 13, y: y - 13 })}h26v21h-11l-6 7v-7h-9Z"/>` +
    line(QUESTION(x, y - 2.5, 0.85), 'line'),
  answer: ({ x, y }) =>
    `<path class="paper1" d="M${pair({ x: x - 13, y: y - 13 })}h26v21h-11l-6 7v-7h-9Z"/>` +
    line(`M${pair({ x: x - 6, y: y - 3 })}l4 5l8-9`, 'line good'),
  change: ({ x, y }) =>
    `<path class="paper1" d="M${pair({ x: x - 10, y: y - 13 })}h20v26h-20Z"/>` +
    line(`M${pair({ x: x - 5, y: y - 6 })}h10m-10 6h10m-10 6h6`, 'line'),
  repair: (at) => sign(at, 'no', 12),
  start: (at) => sign(at, 'start', 13),
  copy: ({ x, y }) =>
    `<path class="yours1" d="M${pair({ x: x - 13, y: y - 11 })}h16v18h-16Z"/>` +
    `<path class="paper1" d="M${pair({ x: x - 5, y: y - 5 })}h16v18h-16Z"/>`,
};

const mix = (one: Point, two: Point, share: number): Point => ({
  x: one.x + (two.x - one.x) * share,
  y: one.y + (two.y - one.y) * share,
});

/** How far an arrow bends up when its data does not say it, and so how high something flies along it. */
const BEND = 60;

/** An arrow as a strip of paper that flies from one thing to another. */
function drawWay({ from, to, carries, bend = BEND }: Way, things: readonly Thing[]) {
  const [start, end] = [from, to].map((id) => {
    if (typeof id !== 'string') return middle(id, 12);
    const thing = things.find((one) => one.id === id);
    if (!thing) throw new Error(`A way leads to "${id}", which is not there in this step.`);
    return middle(thing.at, (thing.up ?? 0) + Math.min(34, highOf(thing) / 2));
  }) as [Point, Point];
  const top = mix(start, end, 0.5);
  top.y -= bend * 2;
  // The arrow begins and ends next to the things and not inside of them.
  const long = Math.hypot(end.x - start.x, end.y - start.y) + Math.abs(bend);
  const [first, last] = [Math.min(0.3, 34 / long), 1 - Math.min(0.35, 46 / long)];
  const at = (t: number) => mix(mix(start, top, t), mix(top, end, t), t);
  const [a, b] = [at(first), at(last)];
  const control = mix(mix(start, top, first), mix(top, end, first), last);
  const tip = at(Math.min(1, last + 20 / long));
  const turn = Math.atan2(tip.y - b.y, tip.x - b.x);
  const head = (along: number, aside: number): Point => ({
    x: b.x + Math.cos(turn) * along - Math.sin(turn) * aside,
    y: b.y + Math.sin(turn) * along + Math.cos(turn) * aside,
  });
  const curve = `M${pair(a)}Q${pair(control)} ${pair(b)}`;
  const center = at((first + last) / 2);
  return {
    svg:
      `<g class="way">${line(curve, 'strip')}${shape([head(-2, -12), head(17, 0), head(-2, 12)], 'head')}` +
      `${line(curve, 'strip inner')}</g>` +
      `<g class="traveler" transform="translate(${pair(center)})">${SHAPES[carries]({ x: 0, y: 0 })}</g>`,
    box: wider(
      around(
        [a, b, center, head(17, 0)].map(({ x, y }) => ({ left: x, right: x, top: y, bottom: y })),
      ),
      16,
    ),
  };
}

/** Makes a part of the scene at least this wide, and at least this high for its width. */
function atLeast({ left, top, right, bottom }: Box, width: number, share = 0): Box {
  const aside = Math.max(0, width - (right - left)) / 2;
  const above = Math.max(0, share * (right - left + aside * 2) - (bottom - top)) / 2;
  return { left: left - aside, right: right + aside, top: top - above, bottom: bottom + above };
}

function labelOf(thing: Thing, text: string, size: number, side: Side): Box {
  const [w, h] = [widthOf(text, size) + size * 0.9, size * 1.5];
  const { x, y } = middle(thing.at, thing.up);
  const [cx, cy] = {
    above: [x, y - highOf(thing) - h / 2 - 3],
    below: [x, y + HALF / 2 + h / 2 + 3],
    left: [x - HALF + 4 - w / 2, y - Math.min(30, highOf(thing) / 2)],
    right: [x + HALF - 4 + w / 2, y - Math.min(30, highOf(thing) / 2)],
  }[side] as [number, number];
  return { left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2 };
}

/** With the width that was measured, a label also fits as long as the browser still loads the font. */
function drawLabel(text: string, { left, top, right, bottom }: Box, size: number): string {
  const [w, h] = [right - left, bottom - top];
  const inner = widthOf(text, size);
  return (
    `<g class="label"><rect x="${short(left)}" y="${short(top)}" width="${short(w)}" height="${short(h)}" rx="${short(size * 0.35)}"/>` +
    `<text x="${short(left + (w - inner) / 2)}" y="${short(top + h / 2 + size * 0.34)}" font-size="${short(size)}" textLength="${short(inner)}">${text}</text></g>`
  );
}

/** Letters on a wide screen, in units of the scene, and how much of a scene is shown there at least. */
const LETTERS = 18;
const WIDE = 800;
/** The width of a picture on a phone of 360 px, and the size that letters have there at least. */
export const PHONE = { width: 328, letters: 14 };

export function drawStep(scene: Scene, step: Step, section: Section): Picture {
  const { things, focus, ways = [], needs = [] } = step;
  const find = (id: string) => {
    const thing = things.find((one) => one.id === id);
    if (!thing) throw new Error(`The step "${step.id}" names "${id}", which is not there.`);
    return thing;
  };
  const active = focus.map(find);
  const labeled = active.flatMap((thing) =>
    thing.label === undefined ? [] : [{ thing, text: thing.label, side: thing.side ?? 'above' }],
  );
  const arrows = ways.map((way) => drawWay(way, things));

  const labelsAt = (size: number) =>
    labeled.map(({ thing, text, side }) => ({ text, box: labelOf(thing, text, size, side) }));
  let size = LETTERS;
  let labels = labelsAt(size);
  // The same for all steps of a scene, so that the floor stays where it is from one step to the next.
  let shown = wider(
    around([
      ...scene.floors.map(boxOfFloor),
      ...[step, ...scene.steps].flatMap(({ things: all, focus: about }) =>
        all.flatMap((thing) => [
          boxOf(thing),
          ...(thing.label !== undefined && about.includes(thing.id)
            ? [labelOf(thing, thing.label, LETTERS, thing.side ?? 'above')]
            : []),
        ]),
      ),
    ]),
    8,
  );
  shown = atLeast(shown, WIDE);
  if (section === 'part') {
    // Larger letters need a larger part of the scene, and there they have to be larger again. It settles
    // after a few rounds.
    for (let round = 0; round < 12; round++) {
      labels = labelsAt(size);
      shown = wider(
        around([
          ...active.map(boxOf),
          ...labels.map(({ box }) => box),
          ...arrows.map(({ box }) => box),
        ]),
        10,
      );
      shown = atLeast(shown, 330, 0.66);
      size = Math.max(15, ((shown.right - shown.left) / PHONE.width) * PHONE.letters);
    }
    labels = labelsAt(size);
  }

  const drawn = backToFront(things).map((thing) => {
    const { x, y } = place(...thing.at, thing.up);
    const state = focus.includes(thing.id) ? 'thing' : 'thing plain';
    return `<g class="${state}"${comingOf(thing)} data-id="${thing.id}" transform="translate(${short(x)} ${short(y)})">${objects[thing.kind].draw(thing.mark)}</g>`;
  });
  /** For play.ts: where something begins to move when it was not there before, and how high it flies. */
  function comingOf({ id, outOf }: Thing): string {
    const way = ways.find(({ to }) => to === id);
    const source = way?.from ?? outOf;
    if (source === undefined) return '';
    const from =
      typeof source === 'string' ? place(...find(source).at, find(source).up) : place(...source);
    return ` data-from="${pair(from)}" data-lift="${way?.bend ?? BEND}"`;
  }
  const threads = needs.map(({ from, to }) => {
    const [a, b] = [find(from), find(to)].map(({ at }) => middle(at)) as [Point, Point];
    return line(`M${pair(a)}L${pair(b)}`, 'need');
  });
  const { left, top, right, bottom } = shown;
  return {
    svg:
      `<svg viewBox="${[left, top, right - left, bottom - top].map(short).join(' ')}" class="${section}" aria-hidden="true" focusable="false">` +
      scene.floors.map(drawFloor).join('') +
      threads.join('') +
      `<g class="things">${drawn.join('')}</g>` +
      arrows.map(({ svg }) => svg).join('') +
      labels.map(({ text, box }) => drawLabel(text, box, size)).join('') +
      '</svg>',
    section: shown,
    labels,
  };
}
