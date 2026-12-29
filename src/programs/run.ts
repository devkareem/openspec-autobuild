import { spawn, type SpawnOptions } from 'node:child_process';
import { Problem } from '../messages/index.ts';

export interface Answer {
  code: number | null;
  out: string;
  err: string;
}

const FILE = 'OPENSPEC_AUTOBUILD_FILE';

/**
 * Starts a program, waits until it has ended, and gives back what it printed.
 * It gets `input` to read, or nothing at all.
 * Windows starts batch files only through its command line, which gives characters such as & and %
 * a meaning of their own. So the path goes there as a variable, and only plain arguments are allowed.
 */
export async function run(
  file: string,
  args: readonly string[],
  { cwd, env = process.env, input }: { cwd: string; env?: NodeJS.ProcessEnv; input?: string },
): Promise<Answer> {
  const options: SpawnOptions = {
    cwd,
    env,
    windowsHide: true,
    stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
  };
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
    // A program may end before it has read everything. Its exit code says if that was a failure.
    child.stdin?.on('error', () => undefined);
    child.stdin?.end(input);
    child.on('close', (code) => {
      resolve({
        code,
        out: Buffer.concat(out).toString('utf8'),
        err: Buffer.concat(err).toString('utf8'),
      });
    });
  });
}

const NAMES_ERROR = /^(?:[\w.]*Error(?: \[\w+\])?|FATAL ERROR|fatal|error): \S/;

/**
 * The line that says why a program failed, for a message in one sentence.
 * A crashed program of Node shows the place in its code first, marks it with a line of ^, and only
 * then says the reason. Others may show warnings first. So a line that names an error comes first.
 */
export function whyItFailed({ code, out, err }: Answer): string {
  const lines = `${err}\n${out}`.split('\n').map((line) => line.trim());
  const mark = lines.findLastIndex((line) => /^\^+$/.test(line));
  const words = lines.slice(mark + 1).filter((line) => /\p{L}/u.test(line));
  return (
    words.find((line) => NAMES_ERROR.test(line)) ??
    words[0] ??
    `it ended with code ${code ?? 'unknown'} and said nothing`
  );
}
