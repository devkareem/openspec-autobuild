// A copy of the project for one reviewer. Whatever happens in it, nothing has to be undone afterward.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { command, git, NAMES } from './checks.mjs';
import { HOME } from './config.mjs';
import { PID, removeLinks } from './files.mjs';

/** How Git writes files here. A clone does not take over these settings, and its files would differ. */
const sameFiles = () =>
  ['core.autocrlf', 'core.eol', 'core.longpaths', 'core.symlinks'].flatMap((key) => {
    const value = git('config', '--default', '', '--get', key);
    return value ? ['--config', `${key}=${value}`] : [];
  });

const install = (folder) => command('pnpm install --frozen-lockfile', { cwd: folder });

/** The project as it was committed last, with its packages. It shares no file and no address with this one. */
export async function makeCopy(name, { prepare = install } = {}) {
  const folder = mkdtempSync(join(tmpdir(), `autobuild-${name}-`));
  const how = ['--quiet', '--no-hardlinks', '--no-checkout', ...sameFiles()];
  git('clone', ...how, resolve('.'), folder);
  git('-C', folder, 'checkout', '--quiet', '--detach', git('rev-parse', 'HEAD'));
  git('-C', folder, 'remote', 'remove', 'origin');
  // The search for private names needs the list, and "end.mjs" needs to know which run it belongs to.
  mkdirSync(join(folder, HOME), { recursive: true });
  for (const file of [NAMES, PID]) if (existsSync(file)) copyFileSync(file, join(folder, file));
  const installed = await prepare(folder);
  return { folder, why: installed?.ok === false ? installed.out : '' };
}

/** Removes a copy. Something in it can still be in use, and then it stays. Returns if it is gone. */
export async function removeCopy(folder) {
  try {
    removeLinks(folder);
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    return true;
  } catch {
    return false;
  }
}
