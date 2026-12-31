// Builds the website, or shows it on this computer.
//
//   node run.ts build     into dist/, and checks every link of the finished pages
//   node run.ts dev       shows the pages while somebody changes them
//   node run.ts preview   shows the finished pages of dist/
import { join } from 'node:path';
import { checkPages } from './checks/pages.ts';
import { checkScenes } from './checks/scenes.ts';

// Astro would tell its makers about each build.
process.env.ASTRO_TELEMETRY_DISABLED = '1';
const { build, dev, preview } = await import('astro');

const root = import.meta.dirname;
const what = process.argv[2];

if (what === 'dev') await dev({ root });
else if (what === 'preview') await preview({ root });
else if (what === 'build') {
  const wrong = checkScenes(join(root, '..'));
  if (!wrong.length) {
    await build({ root, logLevel: 'warn' });
    wrong.push(...checkPages(join(root, 'dist')));
  }
  if (wrong.length) {
    console.error(`The website was not built:\n${wrong.map((one) => `- ${one}`).join('\n')}`);
    process.exitCode = 1;
  } else console.log('The website is in site/dist. To look at it: pnpm site:preview');
} else {
  console.error('Say what to do: node run.ts build, dev or preview.');
  process.exitCode = 1;
}
