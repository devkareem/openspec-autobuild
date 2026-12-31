// Makes a fresh copy of the trial project for one try: node scripts/trial-copy.ts
//
// It finds trial/ by its own place and makes a new folder each time. So it does not matter in which folder the
// terminal stands, and a try never begins with the result of the last one.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync } from 'node:fs';
import { cp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, parse, resolve } from 'node:path';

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
  // Nobody has a key for this made-up name, so a person who signs their commits does not sign this one.
  const who = [
    'user.name=Packing list',
    'user.email=packing-list@example.com',
    'commit.gpgsign=false',
  ];
  git(...who.flatMap((one) => ['-c', one]), 'commit', '--quiet', '-m', 'Start');
  return folder;
}

// The repository can be in a linked folder, and only one of the two paths goes through the link.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(import.meta.filename)) {
  const folder = await copyTrial();
  // The classic command line of Windows does not change the drive with "cd", and PowerShell does not know "/d".
  const isOtherDrive = parse(folder).root.toLowerCase() !== parse(process.cwd()).root.toLowerCase();
  const more = isOtherDrive
    ? `\n\nIn the classic command line (cmd), type "cd /d" instead of "cd".`
    : '';
  console.log(`A fresh copy is ready. Go there and check it:

  cd "${folder}"
  npm install
  npm run check${more}

When you are done, delete the folder.`);
}
