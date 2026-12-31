// What stands on the floor. Every drawing here was made for this project, see ORIGINS.md.
// Each thing is drawn for the tile at (0, 0) and stays inside of its column, so nothing has to be cut.
import {
  block,
  HALF,
  line,
  on,
  pair,
  place,
  QUESTION,
  shape,
  short,
  sign,
  type Material,
  type Size,
} from './shapes.ts';

const lines = (...rows: [x: number, y: number, length: number][]) =>
  line(rows.map(([x, y, length]) => `M${x} ${y}h${length}`).join(''));

const project = (yours: boolean) => {
  const body: Size = { u: [0.1, 0.9], v: [0.1, 0.9], h: [0, 40] };
  const material = yours ? 'yours' : 'paper';
  return (
    block(body, material) +
    on('left', body, line('M11 12L5 20L11 28M21 12L27 20L21 28M18 9L14 31', 'line bold')) +
    on('right', body, lines([5, 12, 14], [9, 20, 17], [9, 28, 11])) +
    on('top', body, line('M16 0V32', yours ? 'line' : 'line dashed'))
  );
};

const page: Size = { u: [0.16, 0.84], v: [0.42, 0.58], h: [0, 50] };

/** A planned change: a document with a title and a list of tasks. Its mark is a number or a sign. */
const change = (mark?: string) => {
  const [{ u, v, h }, cut] = [page, 10];
  // The upper right corner is folded, as in every picture of a document.
  const fold = (part: number) => u[1] - (cut * part) / HALF;
  const front = (at: number, high: number) => place(at, v[1], high);
  const back = (at: number, high: number) => place(at, v[0], high);
  const head = place(0.5, v[1], h[1] + 4);
  return (
    shape(
      [front(u[0], h[1]), back(u[0], h[1]), back(fold(1), h[1]), front(fold(1), h[1])],
      'paper1',
    ) +
    shape(
      [front(fold(1), h[1]), back(fold(1), h[1]), back(u[1], h[1] - cut), front(u[1], h[1] - cut)],
      'paper2',
    ) +
    shape(
      [front(u[1], h[1] - cut), back(u[1], h[1] - cut), back(u[1], 0), front(u[1], 0)],
      'paper3',
    ) +
    shape(
      [
        front(u[0], h[1]),
        front(fold(1), h[1]),
        front(u[1], h[1] - cut),
        front(u[1], 0),
        front(u[0], 0),
      ],
      'paper1',
    ) +
    shape([front(fold(1), h[1]), front(u[1], h[1] - cut), front(fold(1), h[1] - cut)], 'paper3') +
    on(
      'left',
      page,
      '<path class="builder2" d="M3.5 7H14V12H3.5Z"/><path class="paper2" d="M3.5 19H8.5V24H3.5ZM3.5 28H8.5V33H3.5ZM3.5 37H8.5V42H3.5Z"/>' +
        lines([12, 21.5, 11], [12, 30.5, 11], [12, 39.5, 7]),
    ) +
    (mark === undefined
      ? ''
      : mark === 'stuck' || mark === 'waits'
        ? sign(head, mark === 'stuck' ? 'no' : 'waits', 11)
        : `<circle class="yours1" cx="${short(head.x)}" cy="${short(head.y)}" r="11"/><text class="digit" x="${short(head.x)}" y="${short(head.y + 6)}">${mark}</text>`)
  );
};

const sheet: Size = { u: [0.07, 0.93], v: [0.07, 0.93], h: [0, 11] };

/** The same document in a stack, where it lies. */
const lying = (mark?: string) =>
  block(sheet, 'paper') +
  (mark === 'ready' ? on('left', sheet, line('M12 4l3.5 4l7-7', 'line good')) : '') +
  on(
    'top',
    sheet,
    '<path class="builder2" d="M4 4H20V10H4Z"/><path class="paper2" d="M4 14H9V19H4ZM4 23H9V28H4Z"/>' +
      lines([13, 16.5, 16], [13, 25.5, 12]),
  );

const card: Size = { u: [0.14, 0.86], v: [0.42, 0.58], h: [0, 50] };

const plan = (approved: boolean) => {
  const board: Size = { u: [0.06, 0.94], v: [0.38, 0.6], h: [0, 68] };
  return (
    block(board, 'yours') +
    on(
      'left',
      board,
      '<path class="paper1" d="M4 7H31V63H4Z"/><path class="metal2" d="M11 2H24V10H11Z"/>' +
        line('M8 18h.1M8 27h.1M8 36h.1M8 45h.1', 'line bold') +
        lines([13, 18, 14], [13, 27, 10], [13, 36, 13], [13, 45, 8]) +
        (approved
          ? '<circle class="yes" cx="23" cy="54" r="8"/>' + line('M19 54l3 3l5-6', 'mark')
          : line('M10 57h15', 'line dashed')),
    )
  );
};

const wall = (stops: boolean) => {
  const stones: Size = { u: [0, 1], v: [0, 1], h: [0, 21] };
  return (
    block(stones, 'brick') +
    on(
      'left',
      stones,
      line('M0 7H40M0 14H40M13 0V7M33 0V7M3 7V14M23 7V14M13 14V21M33 14V21', 'joint'),
    ) +
    on(
      'right',
      stones,
      line('M0 7H40M0 14H40M7 0V7M27 0V7M17 7V14M37 7V14M7 14V21M27 14V21', 'joint'),
    ) +
    (stops ? sign(place(0.5, 0.5, 29), 'no', 13) : '')
  );
};

/** A machine and no person: whoever builds or reviews is a program. When it rests, its eyes are closed. */
const robot = (material: 'builder' | 'reviewer', rests?: 'stopped' | 'waits') => {
  const head: Size = { u: [0.2, 0.8], v: [0.2, 0.8], h: [30, 56] };
  const antenna = place(0.5, 0.5, 56);
  return (
    block({ u: [0.32, 0.46], v: [0.4, 0.6], h: [0, 9] }, 'dark') +
    block({ u: [0.54, 0.68], v: [0.4, 0.6], h: [0, 9] }, 'dark') +
    block({ u: [0.27, 0.73], v: [0.3, 0.7], h: [8, 28] }, material) +
    block(head, material) +
    on(
      'left',
      head,
      '<path class="dark1" d="M2.5 5H21.5V20H2.5Z"/>' +
        `<path class="eye" d="${rests ? 'M5.5 13h5v2h-5zM13.5 13h5v2h-5z' : 'M6 9h4v6h-4zM14 9h4v6h-4z'}"/>`,
    ) +
    on('right', head, line('M8 9V17M12 9V17M16 9V17', 'line')) +
    line(`M${short(antenna.x)} ${short(antenna.y)}v-9`, 'line bold') +
    (rests
      ? sign({ x: antenna.x, y: antenna.y - 9 }, rests === 'waits' ? 'waits' : 'no', 9)
      : `<circle class="yours1" cx="${short(antenna.x)}" cy="${short(antenna.y - 12)}" r="4.5"/>`)
  );
};

const builder = (rests?: 'stopped' | 'waits') => {
  // A wrench, held in front.
  const hand = place(0.86, 0.72, 20);
  return (
    robot('builder', rests) +
    `<g transform="translate(${short(hand.x)} ${short(hand.y)}) rotate(28)">` +
    '<path class="metal1" d="M-3 16V-4C-9 -7 -9 -16 -3.5 -19V-11H3.5V-19C9 -16 9 -7 3 -4V16Z"/></g>'
  );
};

const reviewer = () => {
  const [low, high, booth] = [0.03, 0.97, 80];
  type Corner = readonly [number, number];
  const [left, back, right, front]: [Corner, Corner, Corner, Corner] = [
    [low, high],
    [low, low],
    [high, low],
    [high, high],
  ];
  const pane = (...corners: Corner[]) =>
    shape(
      [
        ...corners.map(([u, v]) => place(u, v, booth)),
        ...corners.toReversed().map(([u, v]) => place(u, v)),
      ],
      'glass',
    );
  const edge = (from: Corner, to: Corner, h: number, until = h) =>
    `M${pair(place(...from, h))}L${pair(place(...to, until))}`;
  const lens = place(0.62, 0.98, 30);
  return (
    pane(left, back, right) +
    robot('reviewer') +
    pane(left, front) +
    pane(front, right) +
    // The edges in front of the robot are lighter, so that they do not cut it in two.
    line(
      edge(front, front, 0, booth) + edge(left, front, booth) + edge(front, right, booth),
      'shine thin',
    ) +
    line(
      edge(left, back, booth) +
        edge(back, right, booth) +
        edge(left, left, 0, booth) +
        edge(right, right, 0, booth) +
        edge(left, front, 0) +
        edge(front, right, 0),
    ) +
    on(
      'left',
      { u: [low, high], v: [low, high], h: [0, booth] },
      line('M6 26L16 11M6 38L24 12', 'shine'),
    ) +
    // It looks through the glass at the running project.
    line(`M${short(lens.x + 6)} ${short(lens.y + 7)}l8 10`, 'handle') +
    `<circle class="lens" cx="${short(lens.x)}" cy="${short(lens.y)}" r="9.5"/>`
  );
};

const gate = (state: 'open' | 'closed') => {
  const post = (v: readonly [number, number]) => block({ u: [0.38, 0.62], v, h: [0, 54] }, 'metal');
  const door: Size = { u: [0.46, 0.54], v: [0.18, 0.82], h: [2, 52] };
  const top = place(0.5, 0.5, 66);
  return (
    post([0, 0.18]) +
    (state === 'closed'
      ? block(door, 'paper') +
        on('right', door, line('M0 8L25.6 42M0 26L25.6 60M0 -10L25.6 24M0 44L12 60', 'stripe'))
      : '') +
    post([0.82, 1]) +
    block({ u: [0.36, 0.64], v: [0, 1], h: [54, 64] }, 'metal') +
    sign({ x: top.x, y: top.y - 4 }, state === 'open' ? 'yes' : 'no', 14)
  );
};

const browser = () => {
  const frame: Size = { u: [0.02, 0.98], v: [0.42, 0.6], h: [8, 70] };
  return (
    block({ u: [0.3, 0.7], v: [0.34, 0.68], h: [0, 8] }, 'dark') +
    block(frame, 'paper') +
    on(
      'left',
      frame,
      '<path class="metal2" d="M0 0H38.4V11H0Z"/><path class="eye" d="M4 4.2h2.6v2.6h-2.6zM8.6 4.2h2.6v2.6h-2.6zM13.2 4.2h2.6v2.6h-2.6z"/><path class="paper1" d="M19 3.5H36V7.5H19Z"/>' +
        '<path class="yours2" d="M4 16H34V34H4Z"/>' +
        lines([4, 41, 22], [4, 47, 28]) +
        '<path class="builder2" d="M4 52H17V58H4Z"/>',
    )
  );
};

/** The sign for a branch that everybody knows from Git, on a plate. */
const branch = () => {
  const plate: Size = { u: [0.06, 0.94], v: [0.06, 0.94], h: [0, 8] };
  const foot = place(0.5, 0.5, 8);
  const [x, y] = [foot.x, foot.y];
  const node = (dx: number, dy: number) =>
    `<circle class="yours1" cx="${short(x + dx)}" cy="${short(y + dy)}" r="6.5"/>`;
  const path = `M${short(x - 11)} ${short(y - 4)}V${short(y - 58)}M${short(x - 11)} ${short(y - 16)}C${short(x - 11)} ${short(y - 32)} ${short(x + 13)} ${short(y - 24)} ${short(x + 13)} ${short(y - 42)}`;
  return (
    block(plate, 'yours') +
    line(path, 'rail') +
    line(path, 'rail inner') +
    node(-11, -5) +
    node(-11, -58) +
    node(13, -44)
  );
};

/** One of the three parts of the dashboard. They stand side by side and look like one wide screen. */
const dashboard = (shows?: string) => {
  const screen: Size = { u: [0, 1], v: [0.44, 0.6], h: [10, 78] };
  const inside =
    {
      picture:
        '<path class="paper3" d="M5 12H35V19H5Z"/><path class="yes" d="M5 12H12V19H5Z"/>' +
        '<path class="yours2" d="M5 25H35V49H5Z"/><path class="paper1" d="M9 45L17 33L22 40L26 36L31 45Z"/>' +
        lines([6, 56, 20]),
      // A bar for how far it is, and what is built.
      built:
        '<path class="paper3" d="M5 12H35V19H5Z"/><path class="yes" d="M5 12H29V19H5Z"/>' +
        line('M6 31l3 3l5-6M6 43l3 3l5-6M6 55l3 3l5-6', 'line good') +
        lines([18, 32, 15], [18, 44, 15], [18, 56, 11]),
      // Columns with numbers, and a picture as proof.
      proven:
        '<path class="builder2" d="M6 27V19H11V27ZM14 27V14H19V27ZM22 27V17H27V27ZM30 27V11H35V27Z"/>' +
        '<path class="yours2" d="M5 33H35V56H5Z"/><path class="paper1" d="M9 52L17 41L22 48L26 44L31 52Z"/>',
      needs:
        '<circle class="yours1" cx="17" cy="20" r="6"/><path class="yours1" d="M6 39C6 25 28 25 28 39Z"/>' +
        '<path class="no" d="M30 7L38 15.5L30 24L22 15.5Z"/>' +
        line('M30 11.5V16M30 19.5V19.6', 'mark thin') +
        lines([6, 48, 28], [6, 55, 18]),
      // It says that the run waits, and nothing is wrong.
      waits:
        '<circle class="paper1" cx="20" cy="26" r="11"/>' +
        line('M20 19V26L25 29', 'line bold') +
        lines([8, 46, 24], [12, 54, 16]),
    }[shows ?? ''] ?? lines([6, 20, 10], [6, 34, 10], [6, 48, 10]);
  return (
    block({ u: [0.4, 0.6], v: [0.4, 0.64], h: [0, 10] }, 'dark') +
    block(screen, 'dark') +
    on('left', screen, `<path class="paper1" d="M2 6H38V62H2Z"/>${inside}`)
  );
};

/** Round, because all machines here have corners. */
const person = () => {
  const foot = place(0.5, 0.5);
  const [x, y] = [foot.x, foot.y];
  const p = (dx: number, dy: number) => `${short(x + dx)} ${short(y + dy)}`;
  return (
    `<path class="yours2" d="M${p(-17, 2)}C${p(-17, -30)} ${p(-12, -42)} ${p(0, -42)}C${p(12, -42)} ${p(17, -30)} ${p(17, 2)}C${p(10, 11)} ${p(-10, 11)} ${p(-17, 2)}Z"/>` +
    `<path class="yours3 flat" d="M${p(3, -41)}C${p(13, -40)} ${p(17, -28)} ${p(17, 2)}C${p(14, 6)} ${p(9, 8)} ${p(4, 8.5)}C${p(8, -10)} ${p(8, -30)} ${p(3, -41)}Z"/>` +
    line(`M${p(-10, -8)}C${p(-10, -20)} ${p(-9, -25)} ${p(-7, -29)}`) +
    `<circle class="yours1" cx="${short(x)}" cy="${short(y - 55)}" r="14"/>` +
    line(`M${p(-6, -55)}h.1M${p(3, -55)}h.1`, 'line bold') +
    line(`M${p(-6, -49)}C${p(-4, -46)} ${p(1, -46)} ${p(3, -49)}`)
  );
};

/** The light of the scan, over whatever lies on its tile. */
const lamp = () => {
  const [x, y] = [0, 20];
  return (
    `<path class="beam" d="M${x - 8} ${y - 104}L${x - 40} ${y}L${x} ${y + 20}L${x + 40} ${y}L${x + 8} ${y - 104}Z"/>` +
    `<path class="metal1" d="M${x - 16} ${y - 104}C${x - 16} ${y - 124} ${x + 16} ${y - 124} ${x + 16} ${y - 104}Z"/>` +
    line(`M${x} ${y - 119}v-10`, 'line bold')
  );
};

/** A low shelf with binders. What is kept stands on top of it. */
export const SHELF = 46;
const shelf = () => {
  const body: Size = { u: [0.02, 0.98], v: [0.24, 0.76], h: [0, SHELF] };
  const binder = (x: number, floor: number, high: number, material: Material) =>
    `<path class="${material}1" d="M${x} ${floor}v${-high}h4.6v${high}Z"/>`;
  return (
    block(body, 'yours') +
    on(
      'left',
      body,
      '<path class="dark2" d="M3 4H35.4V21.5H3ZM3 25.5H35.4V43H3Z"/>' +
        binder(4.5, 21.5, 14, 'brick') +
        binder(9.1, 21.5, 14, 'paper') +
        binder(13.7, 21.5, 12, 'builder') +
        binder(25, 21.5, 14, 'paper') +
        binder(29.6, 21.5, 14, 'reviewer') +
        binder(4.5, 43, 13, 'paper') +
        binder(15, 43, 14, 'builder') +
        binder(19.6, 43, 14, 'brick') +
        binder(24.2, 43, 12, 'paper'),
    )
  );
};

/** Its long hand is a part of its own, because it turns while a run waits. Later, it stands at another hour. */
const clock = (later: boolean) => {
  const body: Size = { u: [0.02, 0.98], v: [0.4, 0.64], h: [10, 56] };
  const marks = Array.from({ length: 12 }, (_, hour) => {
    const [x, y] = [Math.sin((hour * Math.PI) / 6), -Math.cos((hour * Math.PI) / 6)];
    const from = hour % 3 ? 14.5 : 12.5;
    return `M${short(x * from)} ${short(y * from)}L${short(x * 16.5)} ${short(y * 16.5)}`;
  }).join('');
  return (
    block({ u: [0.14, 0.28], v: [0.42, 0.62], h: [0, 10] }, 'dark') +
    block({ u: [0.72, 0.86], v: [0.42, 0.62], h: [0, 10] }, 'dark') +
    block(body, 'brick') +
    on(
      'left',
      body,
      '<g transform="translate(19.2 23)"><circle class="paper1" r="19"/>' +
        line(marks) +
        line(later ? 'M0 0L-8 -4.5' : 'M0 0L8 4.5', 'line bold') +
        `<g class="${later ? '' : 'hand'}">${line('M0 3V-13', 'line bold')}</g><circle class="dark1" r="1.8"/></g>`,
    )
  );
};

/** A program of another project, in a container as ships carry them. */
const container = (state: 'runs' | 'down') => {
  const body: Size = { u: [0.02, 0.98], v: [0.12, 0.88], h: [0, 42] };
  const top = place(0.5, 0.5, 42);
  // Without light in it, dark lines would not be seen.
  const rib = state === 'runs' ? 'line' : 'shine thin';
  const ribs = (from: number, to: number) =>
    Array.from({ length: Math.floor((to - from) / 4) + 1 }, (_, rib) => `M${from + rib * 4} 5V37`);
  return (
    block(body, state === 'runs' ? 'metal' : 'dark') +
    on('left', body, line(ribs(5, 34).join(''), rib)) +
    // Two doors, each with its bar and its handle.
    on(
      'right',
      body,
      line('M15.2 0V42M8 4V38M22.4 4V38', rib) +
        line('M8 23h4M22.4 23h-4', state === 'runs' ? 'line bold' : 'shine'),
    ) +
    sign({ x: top.x, y: top.y - 7 }, state === 'runs' ? 'yes' : 'no', 13)
  );
};

/** A globe on a stand. */
const internet = () => {
  const { x, y } = place(0.5, 0.5, 40);
  const r = 28;
  const half = (dx: number, sweep: number) =>
    `M${short(x)} ${short(y - r)}A${dx} ${r} 0 0 ${sweep} ${short(x)} ${short(y + r)}`;
  return (
    block({ u: [0.22, 0.78], v: [0.22, 0.78], h: [0, 7] }, 'dark') +
    `<circle class="builder1" cx="${short(x)}" cy="${short(y)}" r="${r}"/>` +
    line(
      `${half(12, 0)}${half(12, 1)}M${short(x)} ${short(y - r)}v${r * 2}M${short(x - r)} ${short(y)}h${r * 2}` +
        `M${short(x - 23.5)} ${short(y - 15)}h47M${short(x - 23.5)} ${short(y + 15)}h47`,
    )
  );
};

const card2 = (face: string) => block(card, 'paper') + on('left', card, face);

interface Drawing {
  /** How far it reaches up from the middle of its tile, for the place of a label and for the section of a phone. */
  high: number;
  draw: (mark?: string) => string;
}

export const objects = {
  person: { high: 70, draw: person },
  project: { high: 57, draw: () => project(true) },
  copy: { high: 57, draw: () => project(false) },
  change: { high: 66, draw: change },
  lying: { high: 29, draw: lying },
  question: { high: 60, draw: () => card2(line(QUESTION(14.5, 24, 1.7), 'line bold')) },
  answer: { high: 60, draw: () => card2(line('M7 26l6 7l10-15', 'line bold good')) },
  plan: { high: 81, draw: (mark) => plan(mark === 'approved') },
  wall: { high: 42, draw: (mark) => wall(mark === 'stops') },
  session: {
    high: 74,
    draw: (mark) => builder(mark === 'stopped' || mark === 'waits' ? mark : undefined),
  },
  reviewer: { high: 100, draw: reviewer },
  gate: { high: 85, draw: (mark) => gate(mark === 'closed' ? 'closed' : 'open') },
  browser: { high: 83, draw: browser },
  branch: { high: 74, draw: branch },
  dashboard: { high: 91, draw: dashboard },
  lamp: { high: 130, draw: lamp },
  shelf: { high: 64, draw: shelf },
  clock: { high: 74, draw: (mark) => clock(mark === 'later') },
  container: { high: 63, draw: (mark) => container(mark === 'down' ? 'down' : 'runs') },
  internet: { high: 69, draw: internet },
} satisfies Record<string, Drawing>;

export type Kind = keyof typeof objects;
