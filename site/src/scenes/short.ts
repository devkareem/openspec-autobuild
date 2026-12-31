// The three short scenes, about what people ask first: what happens when a change gets stuck, when the agent
// has to wait, and what a run cannot reach. The words are in words.ts.
import { SHELF } from '../drawing/objects.ts';
import type { Scene, Step, Thing, Tile } from './format.ts';
import {
  branch,
  builder,
  copy,
  floors,
  main,
  person,
  pile,
  plan,
  project,
  reviewer,
  running,
  tests,
  thing,
  types,
  wall,
} from './main.ts';
import { labels } from './words.ts';

const allOf = (things: readonly Thing[]) => things.map(({ id }) => id);

// A change gets stuck. It is the same place as in the main scene, some changes later.
const place = [project, branch, plan, ...wall, copy, types, tests, reviewer, running];
const onShelf: Tile = [4, 8];
const shelf = thing('shelf', 'shelf', onShelf, { label: labels.shelf, side: 'below' });
const photos = (at: Tile, more: Partial<Thing>) => thing('photos', 'change', at, more);
const kept = photos(onShelf, { up: SHELF, mark: 'stuck', label: labels.kept });
const sharing = thing('sharing', 'change', [9, 7], { mark: '4' });
const search = thing('search', 'change', [11, 8], { mark: '5' });
const finished: Tile = [2, 8];

const stuckSteps: readonly Step[] = [
  {
    id: 'stuck',
    things: [
      ...[...place.filter(({ id }) => id !== 'reviewer'), builder, sharing, search],
      { ...reviewer, label: labels.again },
      ...pile(['recipes', 'groceries'], finished),
      photos([7, 3], { mark: 'stuck', label: labels.stuck, side: 'below' }),
    ],
    focus: ['reviewer', 'builder', 'photos'],
    ways: [{ from: 'reviewer', to: 'builder', carries: 'problem', bend: 60 }],
  },
  {
    id: 'shelf',
    things: [
      ...[...place, builder, sharing, search, shelf, kept],
      ...pile(['recipes', 'groceries'], finished),
    ],
    focus: ['shelf', 'photos', 'copy'],
    ways: [{ from: 'copy', to: 'photos', carries: 'change', bend: 30 }],
  },
  {
    id: 'others',
    things: [
      ...[...place, thing('shelf', 'shelf', onShelf), kept],
      { ...builder, side: 'above' },
      ...pile(['recipes', 'groceries'], finished),
      { ...sharing, mark: 'waits', label: labels.waitsForPhotos, side: 'below' },
      thing('search', 'change', [7, 3], { label: labels.search, side: 'left' }),
    ],
    focus: ['photos', 'shelf', 'sharing', 'search', 'builder'],
    ways: [{ from: [11, 8], to: 'search', carries: 'change', bend: 40 }],
    needs: [{ from: 'sharing', to: 'shelf' }],
  },
  {
    id: 'again',
    things: [
      ...[...place, thing('shelf', 'shelf', onShelf), { ...sharing, mark: 'waits' }],
      thing('second', 'session', [8, 2], { label: labels.newSession }),
      ...pile(['recipes', 'groceries', 'search'], finished),
      photos([7, 3], { label: labels.secondTry, side: 'below' }),
    ],
    focus: ['shelf', 'photos', 'second'],
    ways: [{ from: onShelf, to: 'photos', carries: 'change', bend: 30 }],
  },
];
const stuck: Scene = { floors, steps: stuckSteps };

// The agent has to wait. There is only the copy, the clock and what the person would see.
const clock = thing('clock', 'clock', [7, 7]);
const screens = [0, 1, 2].map((index) =>
  thing(`dashboard-${index}`, 'dashboard', [2 + index, 5], index === 1 ? { mark: 'waits' } : {}),
);
const half = thing('recipes', 'change', [7, 3]);
const inside = [...wall, copy, half];

const waiting: Scene = {
  floors: [
    { id: 'yours', at: [0, 4], size: [5, 3] },
    { id: 'copy', at: [6, 1], size: [4, 4] },
    { id: 'time', at: [6, 6], size: [3, 3] },
    { id: 'to-you', at: [5, 4], size: [1, 1] },
    { id: 'to-time', at: [7, 5], size: [1, 1] },
  ],
  steps: [
    {
      id: 'limit',
      things: [
        ...[...wall, copy, clock, ...screens.map((one) => ({ ...one, mark: 'built' }))],
        { ...half, label: labels.half, side: 'below' },
        { ...builder, mark: 'stopped', label: labels.limit, side: 'above' },
      ],
      focus: ['builder', 'recipes'],
    },
    {
      id: 'clock',
      things: [
        ...[...inside, thing('builder', 'session', builder.at, { mark: 'waits' })],
        { ...clock, label: labels.clock, side: 'below' },
        ...screens.map((one, index) => (index === 1 ? { ...one, label: labels.runWaits } : one)),
      ],
      focus: ['clock', 'builder', ...allOf(screens)],
    },
    {
      id: 'on',
      things: [
        ...[...wall, copy, ...screens.map((one) => ({ ...one, mark: 'built' }))],
        { ...clock, mark: 'later' },
        { ...builder, label: labels.sameSession },
        { ...half, label: labels.recipes, side: 'below' },
      ],
      focus: ['builder', 'recipes', 'clock'],
      ways: [{ from: 'clock', to: 'builder', carries: 'start', bend: 100 }],
    },
  ],
};

// What a run cannot reach. Nothing leads out of the wall, not even a bridge.
const closed = [...wall, thing('wall-8-4', 'wall', [8, 4]), thing('wall-6-3', 'wall', [6, 3])];
const files = thing('project', 'project', [4, 5]);
const branches = thing('branch', 'branch', [2, 5]);
const you = { ...person, at: [3, 7] as const, side: 'above' as const };
const others = [6, 8, 10].map((x, index) => thing(`other-${index}`, 'container', [x, 7]));
const internet = thing('internet', 'internet', [12, 0]);
const session = { ...builder, at: [7, 3] as const };
const theCopy = { ...copy, at: [8, 2] as const };

const outside: Scene = {
  floors: [
    { id: 'yours', at: [1, 5], size: [4, 3] },
    { id: 'copy', at: [6, 1], size: [4, 4] },
    { id: 'others', at: [6, 6], size: [5, 2] },
    { id: 'internet', at: [11, 0], size: [2, 2] },
  ],
  steps: [
    {
      id: 'inside',
      things: [
        ...[...closed, you, internet, theCopy],
        { ...session, side: 'below' },
        { ...files, label: labels.files },
        { ...branches, label: labels.branches },
        ...others.map((one, index): Thing =>
          index === 2 ? { ...one, label: labels.others, side: 'below' } : one,
        ),
      ],
      focus: [...allOf(closed), 'copy', 'builder', 'project', 'branch', ...allOf(others)],
    },
    {
      id: 'push',
      things: [
        ...[files, branches, you, theCopy, ...others],
        { ...session, side: 'above' },
        { ...internet, label: labels.internet },
        ...closed.map((one): Thing =>
          one.id === 'wall-9-1'
            ? { ...one, mark: 'stops', label: labels.noAddress, side: 'below' }
            : one,
        ),
      ],
      focus: ['builder', 'wall-9-1', 'internet'],
      ways: [{ from: 'builder', to: 'wall-9-1', carries: 'change', bend: 40 }],
    },
    {
      id: 'down',
      things: [
        ...[files, branches, internet, ...closed, theCopy],
        { ...session, mark: 'waits', label: labels.paused, side: 'above' },
        { ...you, label: labels.told, side: 'below' },
        ...others.map((one, index): Thing =>
          index === 1 ? { ...one, mark: 'down', label: labels.stopped, side: 'below' } : one,
        ),
      ],
      focus: ['other-1', 'builder', 'person'],
      ways: [{ from: 'other-1', to: 'person', carries: 'problem', bend: 40 }],
    },
    {
      id: 'level',
      things: [
        ...[files, branches, internet, ...closed, theCopy, session, ...others],
        you,
        thing('protection', 'plan', [4, 6], {
          mark: 'approved',
          label: labels.strength,
          side: 'below',
        }),
      ],
      focus: [...allOf(closed), 'person', 'protection'],
      ways: [{ from: 'wall-6-4', to: 'protection', carries: 'question', bend: 30 }],
    },
  ],
};

/** All scenes, by the same names as in words.ts. */
export const scenes = { main, stuck, waiting, outside };
