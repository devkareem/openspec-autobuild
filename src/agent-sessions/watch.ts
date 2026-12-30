import { HOUR, MINUTE, SECOND, type Clock } from './clock.js';
import type { Listener, Session } from './contract.js';
import { minutes } from './text.js';

export interface WatchSettings {
  clock: Clock;
  /** A session without any output for this long is stopped. */
  silent?: number;
  /** A session that waits for its service by itself may be quiet for this long. */
  longestWait?: number;
  /** How often it is looked at. */
  look?: number;
  /** Called every five seconds. A reason that it gives back stops the session. */
  onBeat?: () => string | undefined;
  /** The agent began to wait for its service, or goes on. */
  onWaiting?: (reason: string | undefined) => void;
}

/**
 * The value of our first build. Claude Code prints a line every 30 seconds while a command runs, but
 * another agent may say nothing during a long test.
 */
export const SILENT = 50 * MINUTE;
export const LONGEST_WAIT = 26 * HOUR;
/** What is only in the memory of this program is lost when it ends, so not more than this. */
const BEAT = 5 * SECOND;

/** Starts a session and stops it when it shows no sign of life. */
export function watched(
  open: (listener: Listener) => Session,
  { onEvent, onLine }: Listener,
  {
    clock,
    silent = SILENT,
    longestWait = LONGEST_WAIT,
    look = 30 * SECOND,
    onBeat,
    onWaiting,
  }: WatchSettings,
): { session: Session; waitedTooLong: () => boolean } {
  let quiet = 0;
  let heard = false;
  let waitsSince: number | undefined;
  let tooLong = false;

  const session = open({
    onLine: (line, from) => {
      heard = true;
      onLine?.(line, from);
    },
    onEvent: (event) => {
      if (event.kind === 'waiting' && waitsSince === undefined) {
        waitsSince = clock.now();
        onWaiting?.(event.reason);
      } else if (event.kind !== 'waiting' && waitsSince !== undefined) {
        waitsSince = undefined;
        onWaiting?.(undefined);
      }
      onEvent?.(event);
    },
  });

  const over = new AbortController();
  void session.result.then(() => {
    over.abort();
  });

  const isOver = () => over.signal.aborted;
  const follow = async () => {
    let last = clock.now();
    let looked = last;
    while (!isOver()) {
      await clock.sleep(BEAT, over.signal);
      const now = clock.now();
      // After the computer slept, hours have passed in which nobody could say anything. So one step never
      // counts for more than two looks.
      quiet = heard ? 0 : quiet + Math.min(now - last, 2 * look);
      heard = false;
      last = now;
      if (isOver()) return;
      if (waitsSince !== undefined) {
        // Waiting for the service is not silence.
        quiet = 0;
        tooLong = now - waitsSince >= longestWait;
        if (tooLong) await session.stop('Its service did not answer for too long.');
      } else if (quiet >= silent)
        await session.stop(`It showed no sign of life for ${minutes(quiet)}.`);
      if (!isOver() && now - looked >= look) {
        looked = now;
        // It can fail when the computer is very busy. The next look makes up for it.
        await session.look().catch(() => undefined);
      }
      const reason = isOver() ? undefined : onBeat?.();
      if (reason !== undefined) await session.stop(reason);
    }
  };
  void follow();

  return { session, waitedTooLong: () => tooLong };
}
