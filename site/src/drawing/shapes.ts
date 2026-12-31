// The way of looking at the floor, and the few shapes that everything is made of.
//
// The floor has tiles. (u, v, h) is a place in the scene: u tiles to the right and down, v tiles to the left
// and down, and h units above the floor. Every tile is a diamond, twice as wide as it is high.

/** Half the width of a tile on the picture. */
export const HALF = 40;

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const place = (u: number, v: number, h = 0): Point => ({
  x: (u - v) * HALF,
  y: ((u + v) * HALF) / 2 - h,
});

export const short = (value: number) => String(Math.round(value * 10) / 10);
export const pair = ({ x, y }: Point) => `${short(x)} ${short(y)}`;

/** A material. Its three tones for the top, the left and the right side are in ../look.ts. */
export type Material = 'yours' | 'builder' | 'reviewer' | 'paper' | 'brick' | 'metal' | 'dark';

const TONES = { top: 1, left: 2, right: 3 } as const;
export type Face = keyof typeof TONES;
export const tone = (material: Material, face: Face) => `${material}${TONES[face]}`;

export const shape = (points: readonly Point[], name: string) =>
  `<path class="${name}" d="M${points.map(pair).join('L')}Z"/>`;

export interface Size {
  /** From and to, in parts of the tile, to the right and down. */
  u: readonly [number, number];
  /** The same to the left and down. */
  v: readonly [number, number];
  /** From and to, in units above the floor. */
  h: readonly [number, number];
}

/** A block with the three sides that can be seen. */
export function block({ u: [u0, u1], v: [v0, v1], h: [h0, h1] }: Size, material: Material): string {
  const top = [place(u0, v0, h1), place(u1, v0, h1), place(u1, v1, h1), place(u0, v1, h1)];
  const left = [place(u0, v1, h1), place(u1, v1, h1), place(u1, v1, h0), place(u0, v1, h0)];
  const right = [place(u1, v1, h1), place(u1, v0, h1), place(u1, v0, h0), place(u1, v1, h0)];
  return (
    shape(top, tone(material, 'top')) +
    shape(left, tone(material, 'left')) +
    shape(right, tone(material, 'right'))
  );
}

/**
 * A drawing on one side of a block. It is drawn flat, with 40 units for the width of a tile, and begins at
 * the upper left corner of that side.
 */
export function on(face: Face, { u, v, h }: Size, drawing: string): string {
  const [start, slant] = {
    top: [place(u[0], v[0], h[1]), '1 .5 -1 .5'],
    left: [place(u[0], v[1], h[1]), '1 .5 0 1'],
    right: [place(u[1], v[1], h[1]), '1 -.5 0 1'],
  }[face] as [Point, string];
  return `<g transform="matrix(${slant} ${pair(start)})">${drawing}</g>`;
}

export const line = (path: string, name = 'line') => `<path class="${name}" d="${path}"/>`;

/** A round sign that says something by its form, and not only by its color. */
export function sign(
  at: Point,
  kind: 'yes' | 'no' | 'problem' | 'question' | 'waits' | 'start',
  size = 13,
): string {
  const s = size / 13;
  const [x, y] = [at.x, at.y];
  const p = (dx: number, dy: number) => pair({ x: x + dx * s, y: y + dy * s });
  if (kind === 'problem')
    return (
      `<path class="no" d="M${p(0, -17)}L${p(17, 0)}L${p(0, 17)}L${p(-17, 0)}Z"/>` +
      line(`M${p(0, -8)}L${p(0, 2)}M${p(0, 7)}L${p(0, 7.1)}`, 'mark')
    );
  if (kind === 'no')
    return (
      `<path class="no" d="M${p(-5.5, -13)}L${p(5.5, -13)}L${p(13, -5.5)}L${p(13, 5.5)}L${p(5.5, 13)}L${p(-5.5, 13)}L${p(-13, 5.5)}L${p(-13, -5.5)}Z"/>` +
      line(`M${p(-5, -5)}L${p(5, 5)}M${p(5, -5)}L${p(-5, 5)}`, 'mark')
    );
  const good = kind === 'yes' || kind === 'start';
  const circle = `<circle class="${good ? 'yes' : 'paper1'}" cx="${short(x)}" cy="${short(y)}" r="${short(size)}"/>`;
  if (kind === 'yes') return circle + line(`M${p(-6, 0)}L${p(-1.5, 5)}L${p(6.5, -5)}`, 'mark');
  if (kind === 'start')
    return circle + `<path class="paper1" d="M${p(-3.5, -6.5)}L${p(7, 0)}L${p(-3.5, 6.5)}Z"/>`;
  // The hands of a clock.
  if (kind === 'waits') return circle + line(`M${p(0, -7)}L${p(0, 0)}L${p(5, 3)}`, 'line bold');
  return circle + line(QUESTION(x, y, s), 'line');
}

/** A question mark around this point. As a path, because a letter would need the font. */
export const QUESTION = (x: number, y: number, s: number) => {
  const p = (dx: number, dy: number) => pair({ x: x + dx * s, y: y + dy * s });
  return `M${p(-4.5, -3)}C${p(-4.5, -9.5)} ${p(5, -9.5)} ${p(5, -3.5)}C${p(5, 0)} ${p(0, 0)} ${p(0, 3.5)}M${p(0, 8)}L${p(0, 8.1)}`;
};
