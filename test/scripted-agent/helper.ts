// A program that an agent starts and that goes on by itself: helper.ts <folder> <name> child|parent
// A parent starts the child, and ends when the test lets it. So the child loses its parent.
import { spawn } from 'node:child_process';
import { give, waitFor } from './play.ts';

const [folder = '', name = '', how] = process.argv.slice(2);
if (how === 'parent') {
  spawn(process.execPath, [import.meta.filename, folder, name, 'child'], {
    stdio: 'ignore',
    windowsHide: true,
    detached: true,
  }).unref();
  await waitFor(folder, `the parent of ${name} may end`);
  give(folder, `the parent of ${name} ends`);
  process.exit(0);
}
give(folder, `${name} runs`, `${process.pid} ${Date.now() - process.uptime() * 1000}`);
await waitFor(folder, `${name} may end`);
process.exit(0);
