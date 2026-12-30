// Turns on the search before each push, for this copy of the repository: pnpm hook:on
//
// It is one file where Git looks for it. The search is on when exactly this file is there, and in no other
// case. Nobody has to guess what another hook or a setting does.
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Problem } from '../../src/messages/index.ts';
import { git, topOf } from './git.ts';
import { explain } from './judge.ts';

/** Holds the commit that the owner said yes to. Only the script for GitHub sets it. */
export const FIRST_PUSH = 'AUTOBUILD_FIRST_PUSH';

/** Who made the file. A later version of this script knows it by this line, and writes it anew. */
const MARK = '#!/bin/sh\n# Made by "pnpm hook:on". ';

const HOOK = `${MARK}Git runs this before each push. It looks for private things in everything that
# would be sent, and refuses the main branch. To turn it off, delete this file. Do not change it, because
# "pnpm hook:on" writes it anew.
search=scripts/repository/before-push.ts
if ! [ -f "$search" ]; then
  echo 'Nothing was pushed, because this branch does not have the search for private things.' >&2
  echo 'Next: Bring it up to date with the main branch, with: git merge origin/main. Then push again.' >&2
  exit 1
fi
if ! node -e 'process.exit(process.features.typescript ? 0 : 1)' 2>/dev/null; then
  echo 'Nothing was pushed, because the search for private things needs Node 22.20 or newer.' >&2
  echo 'Next: Install it from https://nodejs.org, or start the push from a terminal that finds it.' >&2
  exit 1
fi
exec node "$search" "$@"
`;

const fileOf = (top: string) =>
  resolve(top, git(top, ['rev-parse', '--git-path', 'hooks/pre-push']));

/** On, off, or the reason why it cannot be turned on here. Only Git says where it looks for hooks. */
export function hookState(top: string): 'on' | 'off' | Problem {
  const file = fileOf(top);
  if (file !== resolve(top, git(top, ['rev-parse', '--git-common-dir']), 'hooks/pre-push'))
    return new Problem(
      `Git looks for hooks in ${dirname(file)} here, and not in this repository, because of the setting core.hooksPath. So the search was not turned on.`,
      'If you do not need that setting, remove it, with: git config --unset core.hooksPath, and try again. Or keep it, and run this yourself before each push: pnpm search:private',
    );
  if (!existsSync(file)) return 'off';
  const text = readFileSync(file, 'utf8');
  if (!text.startsWith(MARK))
    return new Problem(
      `This copy has a pre-push hook of its own in ${file}, and Git runs only one, so the search was not turned on.`,
      'Move that file away if you do not need it, and try again. Or keep it, and run this yourself before each push: pnpm search:private',
    );
  // Git on Linux and macOS passes over a hook that may not be started, and pushes all the same.
  const mayStart = process.platform === 'win32' || (statSync(file).mode & 0o111) !== 0;
  return text === HOOK && mayStart ? 'on' : 'off';
}

/** Says where the file is, or nothing when it was right already. Never writes over the file of somebody else. */
export function turnOn(top: string): string | undefined {
  const state = hookState(top);
  if (state instanceof Problem) throw state;
  if (state === 'on') return undefined;
  const file = fileOf(top);
  mkdirSync(dirname(file), { recursive: true });
  // A file that is there now has the mark. One that somebody makes in this moment stops this.
  writeFileSync(file, HOOK, { flag: existsSync(file) ? 'w' : 'wx' });
  chmodSync(file, 0o755);
  return file;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  try {
    const file = turnOn(topOf(process.cwd()));
    console.log(
      file === undefined
        ? 'The search is on already.'
        : `From now on, each push from this copy is searched for private things first, and the main branch is refused.\nThis was made: ${file}. To turn it off, delete that file.`,
    );
  } catch (error) {
    explain(error);
  }
