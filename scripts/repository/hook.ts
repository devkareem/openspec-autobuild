// Turns on the search before each push, for this copy of the repository: pnpm hook:on
import { chmodSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Problem } from '../../src/messages/index.ts';
import { git, topOf } from './git.ts';
import { explain } from './search.ts';

export const HOOKS = '.githooks';

/** Holds the commit that the owner said yes to. Only the script for GitHub sets it. */
export const FIRST_PUSH = 'AUTOBUILD_FIRST_PUSH';

const setting = (top: string, ...where: string[]) =>
  git(top, ['config', ...where, '--get', 'core.hooksPath'], { allow: [1] });

export const isOn = (top: string) => setting(top) === HOOKS;

export function turnOn(top: string): void {
  const other = setting(top, '--local');
  if (other && other !== HOOKS)
    throw new Problem(
      `This repository already takes its hooks from ${other}, so the search was not turned on.`,
      `If you do not need those, run: git config --unset core.hooksPath. Then try again.`,
    );
  // On Linux and macOS, Git passes over a hook that may not be started, and pushes all the same.
  if (process.platform !== 'win32') chmodSync(join(top, HOOKS, 'pre-push'), 0o755);
  git(top, ['config', '--local', 'core.hooksPath', HOOKS]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  try {
    turnOn(topOf(process.cwd()));
    console.log(
      'From now on, each push from this copy is searched for private things first, and the main branch is refused.',
    );
  } catch (error) {
    explain(error);
  }
