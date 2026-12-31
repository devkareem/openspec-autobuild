// The main scene. A run goes around in a circle: from the project of the person to the plan, into the copy,
// through the checks to the review, and back. The words are in words.ts. The short scenes use its things too.
import type { Scene, Step, Thing, Tile } from './format.ts';
import { labels } from './words.ts';

export const thing = (
  id: string,
  kind: Thing['kind'],
  at: Tile,
  more: Partial<Thing> = {},
): Thing => ({
  id,
  kind,
  at,
  ...more,
});

export const floors = [
  { id: 'review', at: [0, 2], size: [5, 3] },
  { id: 'yours', at: [0, 6], size: [5, 5] },
  { id: 'copy', at: [6, 1], size: [4, 4] },
  { id: 'plan', at: [6, 6], size: [8, 4] },
  // The bridges between them, in the order of the run.
  { id: 'to-plan', at: [5, 8], size: [1, 1] },
  { id: 'to-copy', at: [8, 5], size: [1, 1] },
  { id: 'to-review', at: [5, 3], size: [1, 1] },
  { id: 'to-you', at: [3, 5], size: [1, 1] },
] as const;

// What belongs to the person.
export const person = thing('person', 'person', [4, 10], { label: labels.person, side: 'right' });
export const project = thing('project', 'project', [4, 6], { label: labels.project });
export const branch = thing('branch', 'branch', [1, 8], { label: labels.branch, side: 'left' });
/** Three screens, so that each stands on a tile of its own. */
const board = (shows: readonly string[]) =>
  [0, 1, 2].map((index) => {
    const mark = shows[index];
    return thing(`dashboard-${index}`, 'dashboard', [index, 6], {
      ...(mark === undefined ? {} : { mark }),
      ...(index === 0 ? { label: labels.dashboard } : {}),
    });
  });
const screens = ['dashboard-0', 'dashboard-1', 'dashboard-2'];

// The changes. All on one tile are a stack, and only the highest one has the label.
const names = ['recipes', 'groceries', 'photos', 'sharing'] as const;
export const pile = (
  names: readonly string[],
  at: Tile,
  more: Partial<Thing> = {},
  label?: string,
) =>
  names.map((name, index) =>
    thing(name, 'lying', at, {
      up: index * 12,
      ...more,
      ...(index === names.length - 1 && label !== undefined ? { label } : {}),
    }),
  );
const stack = (at: Tile, more?: Partial<Thing>, label?: string) => pile(names, at, more, label);
const recipes = (at: Tile, side: Thing['side'] = 'below') =>
  thing('recipes', 'change', at, { label: labels.recipes, side });

// The plan: the changes in their order, with lines for what needs what.
export const plan = thing('plan', 'plan', [6, 8], { label: labels.plan });
const start: Tile = [7, 6];
const line = names.map((name, index) =>
  thing(name, 'change', [start[0] + index * 2, start[1] + index], {
    label: labels[name],
    side: 'right',
    mark: String(index + 1),
  }),
);
const waiting = line.slice(1);

// The copy with its wall, which has a way in and a way out.
export const wall = Array.from({ length: 16 }, (_, index): Tile => [
  6 + (index % 4),
  1 + Math.floor(index / 4),
])
  .filter(([x, y]) => x === 6 || x === 9 || y === 1 || y === 4)
  .filter(([x, y]) => !(x === 8 && y === 4) && !(x === 6 && y === 3))
  .map(([x, y]) => thing(`wall-${x}-${y}`, 'wall', [x, y]));
export const copy = thing('copy', 'copy', [7, 2], { label: labels.copy });
export const builder = thing('builder', 'session', [8, 2], {
  label: labels.builder,
  side: 'right',
});
const inside = [...wall, copy, builder];
const working = [...wall, copy, { ...builder, side: 'below' as const }];

// The checks and the review.
export const types = thing('types', 'gate', [5, 3], { label: labels.types });
export const tests = thing('tests', 'gate', [3, 3], { label: labels.tests, side: 'left' });
export const reviewer = thing('reviewer', 'reviewer', [1, 3], { label: labels.reviewer });
export const running = thing('running', 'browser', [0, 4], {
  label: labels.running,
  side: 'below',
});

/** Everything at once, for the first screen. */
export const overview: Step = {
  id: 'overview',
  things: [
    ...[person, project, branch, plan, ...line, ...inside, types, tests, reviewer, running],
    ...board(['built', 'proven', 'needs']),
  ].map(({ id, kind, at, mark }) => thing(id, kind, at, mark === undefined ? {} : { mark })),
  focus: [
    ...['person', 'project', 'branch', 'plan', ...names, 'copy', 'builder', 'types', 'tests'],
    ...['reviewer', 'running', ...wall.map(({ id }) => id), ...screens],
  ],
};

const steps: readonly Step[] = [
  {
    id: 'project',
    things: [person, project, ...stack([1, 7], {}, labels.changes)],
    focus: ['person', 'project', ...names],
  },
  {
    id: 'scan',
    things: [
      person,
      project,
      ...stack([1, 7], { mark: 'ready', side: 'left' }, labels.ready),
      thing('lamp', 'lamp', [1, 7], { up: 48 }),
    ],
    focus: [...names, 'lamp'],
  },
  {
    id: 'questions',
    things: [
      person,
      project,
      ...stack([1, 7]),
      thing('question-1', 'question', [1, 10]),
      thing('question-2', 'question', [2, 10], {
        label: labels.question,
        side: 'below',
        outOf: 'groceries',
      }),
      thing('question-3', 'question', [3, 10], { outOf: 'groceries' }),
      thing('answer', 'answer', [2, 6], { label: labels.answers }),
    ],
    focus: ['person', ...names, 'question-1', 'question-2', 'question-3', 'answer'],
    ways: [
      { from: 'groceries', to: 'question-1', carries: 'question', bend: 5 },
      { from: 'person', to: 'answer', carries: 'answer', bend: 10 },
    ],
  },
  {
    id: 'plan',
    things: [person, project, { ...plan, mark: 'approved', label: labels.approved }, ...line],
    focus: ['plan', ...names],
    needs: [
      { from: 'groceries', to: 'recipes' },
      { from: 'photos', to: 'groceries' },
      { from: 'sharing', to: 'photos' },
    ],
  },
  {
    id: 'copy',
    things: [project, plan, ...line, ...wall, { ...copy, side: 'right' }],
    focus: ['project', 'copy', ...wall.map(({ id }) => id)],
    ways: [{ from: 'project', to: 'copy', carries: 'copy' }],
  },
  {
    id: 'build',
    things: [project, plan, ...waiting, ...inside, recipes([7, 3])],
    focus: ['recipes', 'builder', 'copy'],
    ways: [{ from: start, to: 'recipes', carries: 'change', bend: 25 }],
  },
  {
    id: 'checks',
    things: [
      ...[project, plan, ...waiting, ...working, types, recipes([4, 3])],
      { ...tests, label: labels.failed, mark: 'closed' },
    ],
    focus: ['types', 'tests', 'recipes', 'builder'],
    ways: [{ from: 'recipes', to: 'builder', carries: 'repair', bend: -55 }],
  },
  {
    id: 'review',
    things: [
      ...[project, plan, ...waiting, ...working, types, tests, reviewer, running],
      recipes([8, 3]),
    ],
    focus: ['reviewer', 'running', 'builder'],
    ways: [{ from: 'reviewer', to: 'builder', carries: 'problem', bend: 60 }],
  },
  {
    id: 'finished',
    things: [
      ...[project, branch, plan, ...waiting, ...inside, types, tests, reviewer, running],
      ...board(['picture']),
      recipes([2, 8]),
    ],
    focus: ['branch', 'recipes', ...screens],
    ways: [{ from: 'tests', to: 'recipes', carries: 'change', bend: 30 }],
  },
  {
    id: 'back',
    things: [
      ...[project, branch, plan, ...wall, copy, types, tests],
      ...board(['built', 'proven', 'needs']),
      ...stack([2, 8]),
      person,
    ],
    focus: ['person', 'branch', ...names, ...screens],
  },
];

export const main: Scene = { floors, steps };
