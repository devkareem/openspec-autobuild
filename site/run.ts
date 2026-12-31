// Builds the website, or shows it on this computer.
//
//   node run.ts build     into dist/, and checks every link of the finished pages
//   node run.ts dev       shows the pages while somebody changes them
//   node run.ts preview   shows the finished pages of dist/
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import config from './astro.config.ts';
import { checkPages } from './checks/pages.ts';
import { checkScenes } from './checks/scenes.ts';

// Astro would tell its makers about each build.
process.env.ASTRO_TELEMETRY_DISABLED = '1';
const { build, dev, preview } = await import('astro');

const root = import.meta.dirname;
const dist = join(root, 'dist');
const what = process.argv[2];

function stop(message: string): void {
  console.error(message);
  process.exitCode = 1;
}

/** Pages that are old or wrong do not stay, because nobody could tell them from good ones. */
function clear(): boolean {
  try {
    rmSync(dist, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    return true;
  } catch {
    stop('Another program uses a file in site/dist. Close it, and build again.');
    return false;
  }
}

async function make(): Promise<void> {
  if (!clear()) return;
  const wrong = checkScenes(join(root, '..'));
  if (!wrong.length) {
    await build({ root, logLevel: 'warn' });
    wrong.push(...checkPages(dist, config.base));
  }
  if (!wrong.length) console.log('The website is in site/dist. To look at it: pnpm site:preview');
  else if (clear())
    stop(`The website was not built:\n${wrong.map((one) => `- ${one}`).join('\n')}`);
}

if (what === 'build') await make();
else if (what === 'dev') await dev({ root });
else if (what !== 'preview') stop('Say what to do: node run.ts build, dev or preview.');
else if (existsSync(dist)) await preview({ root });
else stop('There is no finished website in site/dist. Build it first: pnpm site:build');
