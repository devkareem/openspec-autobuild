import { spawn, type SpawnOptions } from 'node:child_process';
import { Problem } from '../messages/index.js';

export interface Answer {
  code: number | null;
  out: string;
  err: string;
}

const FILE = 'OPENSPEC_AUTOBUILD_FILE';

/**
 * Starts a program, waits until it has ended, and gives back what it printed.
 * Windows starts batch files only through its command line, which gives characters such as & and %
 * a meaning of their own. So the path goes there as a variable, and only plain arguments are allowed.
 */
export async function run(
  file: string,
  args: readonly string[],
  { cwd, env = process.env }: { cwd: string; env?: NodeJS.ProcessEnv },
): Promise<Answer> {
  const options: SpawnOptions = { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] };
  const batch = /\.(cmd|bat)$/i.test(file);
  if (batch) {
    const special = args.find((arg) => !/^[\w./:=-]+$/.test(arg));
    if (special !== undefined) throw new Error(`"${special}" cannot be given to a batch file.`);
    if (cwd.startsWith('\\\\'))
      throw new Problem(
        `Windows cannot start ${file} in the network folder ${cwd}.`,
        'Give the network folder a drive letter, and start this program there.',
      );
  }
  return new Promise((resolve, reject) => {
    const child = batch
      ? spawn(`"%${FILE}%" ${args.join(' ')}`, {
          ...options,
          env: { ...env, [FILE]: file },
          shell: true,
        })
      : spawn(file, args, options);
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout?.on('data', (chunk: Buffer) => out.push(chunk));
    child.stderr?.on('data', (chunk: Buffer) => err.push(chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      resolve({
        code,
        out: Buffer.concat(out).toString('utf8'),
        err: Buffer.concat(err).toString('utf8'),
      });
    });
  });
}

/** The first line with words that a failed program printed, for a message in one sentence. */
export function firstLine({ code, out, err }: Answer): string {
  const line = `${err}\n${out}`
    .split('\n')
    .map((text) => text.trim())
    .find((text) => /\p{L}/u.test(text));
  return line ?? `it ended with code ${code ?? 'unknown'} and said nothing`;
}
