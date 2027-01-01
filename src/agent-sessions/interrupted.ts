// Which programs of a session can still be there. This program can end at any time, such as after a crash or
// when somebody closes the terminal. So that is in the store before it is needed.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Problem } from '../messages/index.js';
import { ProgramTree, type Traces } from './programs.js';
import { READABLE } from './records.js';
import { Store } from './store.js';

/** The run cannot be used now, because somebody else does. */
export const alreadyGoingOn = (record: string) =>
  new Problem(
    'This run is already going on in another program.',
    `Wait until it is done, or end that program first. Its number is in ${record}.`,
  );

/** Does something that only one program may do in this folder at a time. `busy` is for whoever comes second. */
export async function alone<Value>(
  folder: string,
  busy: Problem,
  work: (store: Store) => Promise<Value>,
): Promise<Value> {
  const store = new Store(folder);
  if (!(await store.open())) throw busy;
  try {
    return await work(store);
  } finally {
    store.close();
  }
}

/**
 * Does something that needs a run at rest, such as removing the folder that it works in. What an interrupted
 * session left running is stopped before, and meanwhile nobody can go on with the run.
 */
export async function atRest<Value>(folder: string, work: () => Promise<Value>): Promise<Value> {
  // Without this file, no session has ever begun.
  if (!existsSync(new Store(folder).file)) return work();
  return alone(folder, alreadyGoingOn(join(folder, READABLE)), async (store) => {
    await new Interrupted(store).tidyUp();
    return work();
  });
}

export class Interrupted {
  readonly #store: Store;
  #isLeft = false;

  constructor(store: Store) {
    this.#store = store;
  }

  /**
   * Stops what a session left behind when it was interrupted. Otherwise two agents would work on the same
   * project. When that is not possible, the next start still knows it.
   */
  async tidyUp(): Promise<void> {
    const traces = this.#store.read('traces') as Traces | undefined;
    if (!traces) return;
    const left = await ProgramTree.stopLeft(traces);
    if (left.length > 0) {
      const names = left.map(({ pid, name }) => `${pid} (${name})`).join(', ');
      throw new Problem(
        `A session was interrupted, and some of its programs could not be stopped: ${names}`,
        'End them yourself, and start the run again. It goes on where it stopped.',
      );
    }
    this.ended();
  }

  /** A session runs, and these are its programs so far. */
  runs(traces: Traces): void {
    this.#store.write('traces', traces);
  }

  /** Everything has ended that the session had started. */
  ended(): void {
    this.#store.write('traces');
    this.#isLeft = false;
  }

  /** The session is over, but programs of it can still be there. */
  leaves(traces: Traces): void {
    this.#store.write('traces', traces);
    this.#isLeft = true;
  }

  /** If the last session has not ended for certain. Then nobody can say yet what it changed. */
  get isLeft(): boolean {
    return this.#isLeft;
  }
}
