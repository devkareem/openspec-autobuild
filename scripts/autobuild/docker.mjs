// Watches if Docker goes down during the run. It only looks.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { LABEL } from './linux.mjs';

const run = promisify(execFile);
const options = { timeout: 60_000, maxBuffer: 1 << 26, windowsHide: true };

/** The running containers of others with the time of their start, or null when Docker does not answer. */
export async function containers() {
  try {
    const { stdout: ids } = await run('docker', ['ps', '--quiet'], options);
    const list = ids.split(/\s+/).filter(Boolean);
    if (list.length === 0) return new Map();
    const format = '{{.Name}} {{.State.StartedAt}}';
    // One of them may have ended in between. Then the others are still in the output of the error.
    const { stdout } = await run('docker', ['inspect', '--format', format, ...list], options).catch(
      (error) => error,
    );
    return new Map(
      (stdout ?? '')
        .split('\n')
        .filter((l) => l.trim() && !l.startsWith(`/${LABEL}-`))
        .map((l) => l.trim().split(' ')),
    );
  } catch {
    return null;
  }
}

/** One container that starts again is normal here. All at once means that Docker itself went down. */
export const wentDown = (before, now) =>
  Boolean(before?.size) && ![...before].some(([name, started]) => now?.get(name) === started);

/** Looks once a minute and calls `alarm` once. Returns a function that ends the watch. */
export async function watchDocker(alarm, { look = containers, every = 60_000 } = {}) {
  let before = await look();
  let silent = 0;
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    const now = await look();
    busy = false;
    // A busy Docker may miss an answer or two.
    silent = now ? 0 : silent + 1;
    if (!now && silent < 3) return;
    if (wentDown(before, now)) {
      clearInterval(timer);
      alarm();
    }
    before = now ?? before;
  }, every);
  timer.unref();
  return () => clearInterval(timer);
}
