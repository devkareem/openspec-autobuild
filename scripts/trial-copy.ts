// Makes a fresh copy of the trial project for one try: node scripts/trial-copy.ts
//
// It finds trial/ by its own place and makes a new folder each time. So it does not matter in which folder the
// terminal stands, and a try never begins with the result of the last one.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { cp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const trial = resolve(import.meta.dirname, '../trial');

/** A repository with one commit. Its path does not say that it is a try, because a builder can see it. */
export async function copyTrial(place = tmpdir()): Promise<string> {
  const folder = join(mkdtempSync(join(place, 'p-')), 'packing-list');
  const left = ['.git', 'node_modules'];
  await cp(trial, folder, { recursive: true, filter: (file) => !left.includes(basename(file)) });
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: folder, stdio: ['ignore', 'ignore', 'inherit'] });
  git('init', '--quiet', '-b', 'main');
  git('add', '-A');
  const who = ['-c', 'user.name=Packing list', '-c', 'user.email=packing-list@example.com'];
  git(...who, 'commit', '--quiet', '-m', 'Start');
  return folder;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(`A fresh copy is ready. Go there and check it:

  cd "${await copyTrial()}"
  npm install
  npm run check

When you are done, delete the folder.`);
