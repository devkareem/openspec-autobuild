// A program that an agent starts and that goes on by itself: helper.ts <folder> <name> child|parent [file]
// With a file, it writes that one when the test lets it, such as a build that watches a project.
// A parent starts the child, and ends when the test lets it. So the child loses its parent.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { give, waitFor } from './play.ts';

const [folder = '', name = '', how, file] = process.argv.slice(2);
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
give(folder, `${name} runs`, `${process.pid} ${Date.now()}`);
if (file) {
  await waitFor(folder, `${name} may write`);
  writeFileSync(file, 'written later\n');
}
await waitFor(folder, `${name} may end`);
process.exit(0);
