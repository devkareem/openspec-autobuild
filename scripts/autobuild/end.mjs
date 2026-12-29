// Ends a program that a session started: node scripts/autobuild/end.mjs <process id>
// It refuses when it cannot prove that the program belongs to this run.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { HOME } from './config.mjs';
import { family, programs, stopFamily } from './processes.mjs';

const plain = (text) => text.toLowerCase().replaceAll('\\', '/');

/** Why this program may not be ended, or an empty text. */
export function whyNot(list, pid, { run, self, folder }) {
  const target = list.find((p) => p.pid === pid);
  if (!target)
    return `No program has the Windows process id ${pid}. Git Bash shows its own numbers: use the WINPID column of "ps".`;
  if (family(list, pid).some((p) => p.pid === self))
    return 'This program is the run or the session that you are in.';
  const ours =
    family(list, run).includes(target) || `${plain(target.command)}/`.includes(`${plain(folder)}/`);
  return ours
    ? ''
    : `Nothing shows that ${pid} (${target.name}) belongs to this run, so it stays. Leave it alone.`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pid = Number(process.argv[2]);
  const why = whyNot(programs(), pid, {
    run: Number(readFileSync(join(HOME, 'run.pid'), 'utf8')),
    self: process.pid,
    folder: resolve('.'),
  });
  if (why) {
    console.error(why);
    process.exit(1);
  }
  console.log(
    `Ended: ${stopFamily(pid)
      .map((p) => `${p.pid} ${p.name}`)
      .join(', ')}`,
  );
}
