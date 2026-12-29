// Turns on the search before each push, for this copy of the repository: pnpm hook:on
import { chmodSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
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

/** The hooks that Git runs in this copy now, except the samples that it makes itself. */
function ownHooks(folder: string): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => !entry.isDirectory() && !/\.\w+$/.test(entry.name))
    .map(({ name }) => name)
    .filter(
      (name) => process.platform === 'win32' || (statSync(join(folder, name)).mode & 0o111) !== 0,
    );
}

/** Why the search cannot be turned on without a decision of the person, or nothing. */
export function obstacle(top: string): Problem | undefined {
  if (isOn(top)) return undefined;
  const folder = resolve(top, git(top, ['rev-parse', '--git-path', 'hooks']));
  const own = ownHooks(folder);
  if (!own.length && !setting(top, '--local')) return undefined;
  return new Problem(
    `This copy already has hooks in ${folder}${own.length ? `: ${own.join(', ')}` : ''}. Git runs the hooks of one folder only, so the search was not turned on.`,
    `To keep yours, let your own pre-push hook run this line: sh ${HOOKS}/pre-push "$@". If you do not need them, move them away, or run: git config --unset core.hooksPath. Then try again.`,
  );
}

export function turnOn(top: string): void {
  const problem = obstacle(top);
  if (problem) throw problem;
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
