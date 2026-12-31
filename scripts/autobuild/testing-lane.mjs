// Plays the program of one change for coordinate.test.mjs, in a folder and a process of its own.
// What the sessions of a test do stands in behavior.mjs of its main folder.
import { appendFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { STOP } from './change.mjs';
import { turnFrom } from './autobuild.mjs';
import { runLane } from './lane.mjs';
import { archive, checks, good, normal, realCopy } from './testing.mjs';

const [name, log, ...flags] = process.argv.slice(2);
const main = dirname(dirname(log));
const {
  answer = () => {},
  check = () => '',
  beforeCommit = () => {},
} = await import(pathToFileURL(join(main, '.autobuild/behavior.mjs')).href);
const note = (text) => appendFileSync(join(main, '.autobuild/events'), `${text}\n`);
process.on('disconnect', () => writeFileSync(STOP, ''));
try {
  await runLane({
    name,
    log,
    retry: flags.includes('--retry'),
    turn: turnFrom(process),
    wait: async () => {},
    copy: realCopy,
    archive: async (change) => {
      await archive(change);
      await beforeCommit(name);
    },
    runChecks: async (change, base) => {
      const { report } = await checks(change, base);
      return { report: report || (await check(name)) || '', notChecked: [] };
    },
    session: async (call) => {
      const title = call.name.split(': ')[1];
      note(`begin ${name} ${title}`);
      const c = { name, title, call, ...call, name };
      const r = (await answer(c)) ?? normal(c) ?? good();
      note(`end ${name} ${title}`);
      return r;
    },
  });
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
process.exit();
