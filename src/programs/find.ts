import { accessSync, constants, readFileSync, statSync } from 'node:fs';
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path';

const windows = process.platform === 'win32';
const endings = windows ? ['.exe', '.com', '.cmd', '.bat'] : [''];

function canBeStarted(file: string): boolean {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

/** Windows itself does not care if this variable is called PATH or Path. A copy of all variables does. */
const pathOf = (env: NodeJS.ProcessEnv) =>
  Object.entries(env).find(([key]) => (windows ? key.toUpperCase() : key) === 'PATH')?.[1] ?? '';

/**
 * The full path of a program of this computer. Windows would look into the current folder first, and
 * there a project could put a program of the same name. So only full folders of PATH count.
 */
export function findOnPath(name: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  return pathOf(env)
    .split(delimiter)
    .map((folder) => folder.replaceAll('"', ''))
    .filter((folder) => isAbsolute(folder))
    .flatMap((folder) => endings.map((ending) => join(folder, name + ending)))
    .find(canBeStarted);
}

/**
 * What a batch file of npm or pnpm starts. Windows changes signs such as & and % on the way through a
 * batch file, so a program that needs free text in its arguments is started without it.
 * Any other file is given back as it is, and undefined means a batch file of an unknown kind.
 */
export function behindBatchFile(file: string): { file: string; args: string[] } | undefined {
  if (!/\.(cmd|bat)$/i.test(file)) return { file, args: [] };
  const line = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .findLast((text) => /%\*\s*$/.test(text));
  const target = /"([^"]+)"\s+%\*\s*$/.exec(line ?? '')?.[1];
  if (target === undefined) return undefined;
  // The folder of the batch file itself can have a % in its name. A variable in the rest is unknown.
  const rest = target.replace(/^%(?:~dp0|dp0%)[\\/]?/i, '');
  const real = resolve(dirname(file), rest);
  if (rest.includes('%') || !canBeStarted(real)) return undefined;
  if (/\.exe$/i.test(real)) return { file: real, args: [] };
  return /\.[cm]?js$/i.test(real) ? { file: process.execPath, args: [real] } : undefined;
}
