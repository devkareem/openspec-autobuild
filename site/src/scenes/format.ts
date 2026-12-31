// The format of a scene. A scene is data: its words, and for each step what stands where and what goes where.
// The renderer in ../drawing knows nothing about the story, and the story nothing about drawing.
import type { Kind } from '../drawing/objects.ts';

/** A requirement of the program, by its name in openspec/specs or openspec/changes. */
export interface Shown {
  capability: string;
  requirement: string;
}

export type Counter = 'finished' | 'reviews' | 'found' | 'repairs';

export interface StepWords {
  id: string;
  title: string;
  /** One to three sentences. */
  text: readonly string[];
  /** What is different after this step, in one or two short sentences. */
  changed: string;
  /** Everything in the program that the step tells about. */
  shows: readonly Shown[];
  numbers?: Readonly<Record<Counter, number>>;
}

export interface Words {
  title: string;
  steps: readonly StepWords[];
}

/** A tile of the floor: the first number goes to the right and down, the second to the left and down. */
export type Tile = readonly [number, number];

/** Where a label stands, seen from its thing. */
export type Side = 'above' | 'below' | 'left' | 'right';

/** Something that stands on one whole tile. Nothing is larger, so the order from back to front is simple. */
export interface Thing {
  /** The same thing has the same name in every step. So play.ts knows what moves, and from where. */
  id: string;
  kind: Kind;
  at: Tile;
  /** How many units above the floor it begins, when it lies on something else. */
  up?: number;
  label?: string;
  side?: Side;
  /** A number or a state that is drawn on it, such as the place in the plan. */
  mark?: string;
  /** The thing that it comes out of when it is new. For the end of a way, that is where the way begins. */
  outOf?: string;
}

/** What travels on a way. Each has a shape of its own. */
export type Traveler = 'change' | 'repair' | 'problem' | 'question' | 'answer' | 'copy' | 'start';

/** Something that goes to a thing, from another one or from a tile. An arrow shows it, on which it travels. */
export interface Way {
  from: string | Tile;
  to: string;
  carries: Traveler;
  /** How far the arrow bends up, in units. Below zero, it bends down. */
  bend?: number;
}

/** One change needs another one. Drawn as a line on the floor. */
export interface Need {
  from: string;
  to: string;
}

/** A place on the floor. */
export interface Floor {
  id: string;
  at: Tile;
  /** Tiles to the right and down, and to the left and down. */
  size: Tile;
}

export interface Step {
  /** Has the same name as the step in the words. */
  id: string;
  things: readonly Thing[];
  /** The things that this step is about. They have color, and all others are plain. */
  focus: readonly string[];
  ways?: readonly Way[];
  needs?: readonly Need[];
}

export interface Scene {
  floors: readonly Floor[];
  steps: readonly Step[];
}
