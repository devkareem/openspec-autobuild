import { execFile } from 'node:child_process';
import { Problem } from '../messages/index.js';
import { findOnPath } from '../programs/index.js';

/** Git with exact bytes in both directions. */
export function git(
  folder: string,
  args: string[],
  { input, env = {} }: { input?: string; env?: Record<string, string> } = {},
): Promise<Buffer> {
  const file = findOnPath('git');
  if (file === undefined)
    throw new Problem(
      'Git was not found on this computer.',
      'Install it from https://git-scm.com.',
    );
  return new Promise((resolve, reject) => {
    const child = execFile(
      file,
      args,
      {
        ...{ cwd: folder, encoding: 'buffer', maxBuffer: 1 << 30, windowsHide: true },
        env: { ...process.env, ...env },
      },
      (error, out, err) => {
        if (error)
          reject(new Error(`git ${args[0] ?? ''}: ${err.toString().trim() || error.message}`));
        else resolve(out);
      },
    );
    child.stdin?.on('error', () => undefined);
    child.stdin?.end(input);
  });
}

/** Without the line break that Git adds. A name can end with a space, or with another line break. */
export const textFrom = async (folder: string, args: string[]) =>
  (await git(folder, args)).toString().replace(/\n$/, '');

/** For answers whose entries end with a zero, because names can hold every other sign. */
export const listFrom = async (folder: string, args: string[]) =>
  (await git(folder, args)).toString().split('\0').filter(Boolean);
