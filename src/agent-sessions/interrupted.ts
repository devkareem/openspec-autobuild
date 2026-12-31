// Which programs of a session can still be there. This program can end at any time, such as after a crash or
// when somebody closes the terminal. So that is in the store before it is needed.
import { Problem } from '../messages/index.js';
import { ProgramTree, type Traces } from './programs.js';
import type { Store } from './store.js';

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
