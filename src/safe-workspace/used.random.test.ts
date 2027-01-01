// Programs come into a copy, save files there by the way that they have already, and leave, while somebody cleans up
// again and again. Nothing says what comes first. One thing is always true: what a program has saved is still there.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import { copyOf, newProject } from '../../test/copies.js';
import { git, newFolder } from '../../test/helpers.js';
import { random } from '../../test/random.js';
import { asProblem } from '../messages/index.js';
import { findCopy, removeCopy, type Copy } from './index.js';

/** Stands in the copy, or only has a file of it open. It says what it has saved, and not what it was refused. */
const VISITOR = `
const { closeSync, openSync, writeFileSync, writeSync } = require('node:fs');
const { spawn } = require('node:child_process');
const [way, name, file, ...waits] = process.argv.slice(1);
const saved = (what) => console.log('saved ' + what);
if (way === 'hands over') {
  // Another program goes on in the same folder, and this one is gone at once.
  const args = ['-e', process.env.VISITOR, 'stands', name, file, ...waits];
  spawn(process.execPath, args, { stdio: 'inherit', detached: true, windowsHide: true }).unref();
} else (async () => {
  let open;
  try {
    if (way === 'holds') open = openSync(file, 'a');
  } catch {
    return;
  }
  for (const [i, wait] of waits.entries()) {
    await new Promise((resolve) => setTimeout(resolve, Number(wait)));
    const what = name + '-' + i;
    try {
      if (open === undefined) writeFileSync(what + '.txt', what);
      else writeSync(open, what + '\\n');
      saved(what);
    } catch {}
  }
  if (open !== undefined) closeSync(open);
})();`;

interface Visit {
  way: 'stands' | 'holds' | 'hands over';
  /** In the copy. */
  folder: string;
  saved: string[];
  over: Promise<unknown>;
}

function visit(copy: Copy, r: ReturnType<typeof random>, name: string): Visit {
  const way = r.pick(['stands', 'stands', 'holds', 'hands over'] as const);
  const folder = join(copy.workIn, r.pick(['.', 'src']));
  // Most of them only stand there at first. So nothing but the program itself shows that somebody is there.
  const waits = Array.from({ length: 1 + r.whole(12) }, (_, i) => String(r.whole(i ? 40 : 800)));
  const program = spawn(
    process.execPath,
    ['-e', VISITOR, way, name, join(copy.workIn, 'a.txt'), ...waits],
    {
      ...{ cwd: way === 'holds' ? newFolder() : folder, windowsHide: true },
      ...{ env: { ...process.env, VISITOR }, stdio: ['ignore', 'pipe', 'inherit'] },
    },
  );
  let out = '';
  program.stdout.on('data', (text: Buffer) => (out += text.toString()));
  const saved: string[] = [];
  // Whoever has taken over still has the output open. And when the folder is gone already, nobody can come in.
  const over = Promise.race([once(program, 'close'), once(program, 'error')]).catch(
    () => undefined,
  );
  return {
    ...{ way, folder, saved },
    over: over.then(() =>
      saved.push(...[...out.matchAll(/^saved (.+)$/gm)].map(([, one = '']) => one)),
    ),
  };
}

const COUNT = Number(process.env.LIVES ?? (process.platform === 'win32' ? 1 : 3));
const FIRST = Number(process.env.SEED ?? Math.floor(Math.random() * 1e9));

describe('The copy can be removed', () => {
  // What the programs do at the same time is another thing each time, so a seed repeats only the steps.
  it.each(Array.from({ length: COUNT }, (_, i) => FIRST + i))(
    'and nothing that a program saves in it meanwhile is lost (SEED=%i LIVES=1)',
    async (seed) => {
      const r = random(seed);
      const project = newProject({ 'src/b.txt': 'b\n' });
      const done: string[] = [];
      try {
        for (let round = 0; round < 4; round++) {
          const copy = findCopy(project) ?? (await copyOf(project));
          const visits: Visit[] = [];
          const come = async () => {
            for (let i = 0; i < 3; i++) {
              await sleep(r.whole(250));
              visits.push(visit(copy, r, `round-${round}-${i}`));
            }
          };
          const coming = come();
          await sleep(r.whole(600));
          const problem = await removeCopy(project).then(() => undefined, asProblem);
          await coming;
          await Promise.all(visits.map(({ over }) => over));
          done.push(
            `${problem ? 'KEPT' : 'CLEAN'}: ${visits.map(({ way, saved }) => `${way} ${saved.length}`).join(', ')}`,
          );
          if (!problem) {
            expect(existsSync(copy.folder)).toBe(false);
            expect(visits.flatMap(({ saved }) => saved)).toEqual([]);
            continue;
          }
          expect(findCopy(project)).toEqual(copy);
          const held = readFileSync(join(copy.workIn, 'a.txt'), 'utf8').split('\n');
          for (const { way, folder, saved } of visits)
            for (const one of saved)
              if (way === 'holds') expect(held).toContain(one);
              else expect(readFileSync(join(folder, `${one}.txt`), 'utf8')).toBe(one);
          // The person looks at it, and needs nothing of it. Then nothing keeps the copy any more.
          git(copy.folder, 'reset', '--quiet', '--hard');
          git(copy.folder, 'clean', '--quiet', '--force', '-d');
          mkdirSync(join(copy.workIn, 'src'), { recursive: true });
          if (r.whole(2)) expect(await removeCopy(project)).toEqual({ folder: copy.folder });
        }
      } catch (error) {
        throw new Error(`SEED=${seed} LIVES=1 repeats these steps:\n${done.join('\n')}`, {
          cause: error,
        });
      }
    },
  );
});
