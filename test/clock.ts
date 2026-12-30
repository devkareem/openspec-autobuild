import type { Clock } from '../src/agent-sessions/clock.js';

export const soon = () => new Promise((resolve) => setTimeout(resolve, 5));

/**
 * A clock that the test controls. What a run waits for between two sessions passes at once. While a
 * session runs, nothing passes until the test says so, because the session itself is a real program.
 */
export class TestClock implements Clock {
  #now = Date.parse('2026-01-05T10:00:00.000Z');
  readonly #sleepers = new Set<{ until: number; wake: () => void }>();

  now = () => this.#now;

  /** The computer sleeps, or somebody sets its clock. Nobody wakes up for that. */
  jump(ms: number): void {
    this.#now += ms;
  }

  sleep = (ms: number, signal?: AbortSignal) =>
    new Promise<void>((resolve) => {
      if (!signal || signal.aborted) {
        if (!signal) this.#now += ms;
        setImmediate(resolve);
        return;
      }
      const sleeper = {
        until: this.#now + ms,
        wake: () => {
          this.#sleepers.delete(sleeper);
          resolve();
        },
      };
      this.#sleepers.add(sleeper);
      signal.addEventListener('abort', sleeper.wake);
    });

  /** Waits until somebody sleeps, and then lets this time pass for them. */
  async pass(ms: number): Promise<void> {
    while (this.#sleepers.size === 0) await soon();
    this.#wakeAfter(ms);
  }

  /** Lets time pass in such pieces until something has happened. */
  async passUntil(ms: number, happened: () => boolean): Promise<void> {
    while (!happened()) {
      if (this.#sleepers.size > 0) this.#wakeAfter(ms);
      await soon();
    }
  }

  #wakeAfter(ms: number): void {
    this.#now += ms;
    for (const sleeper of [...this.#sleepers]) if (sleeper.until <= this.#now) sleeper.wake();
  }
}
