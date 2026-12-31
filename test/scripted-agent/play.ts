// What a program that stands in for an agent can do. The programs in this folder are started by Node
// without a build, so their imports end in .ts.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export type Play =
  /** Prints this exactly, also half of a line. */
  | { print: string }
  | { printBytes: number[] }
  | { complain: string }
  /** Files in the folder of the session. Without text, the file is removed. */
  | { write: Record<string, string | null> }
  /**
   * Starts a program that goes on by itself. As an orphan, it is started by another one in between,
   * which ends when the test lets it. It can write a file of the session when the test lets it. A clean one
   * gets no variables, as with "env -i".
   */
  | { start: string; orphan?: true; holdsOutput?: true; writes?: string; clean?: true }
  /** So that two pieces of output arrive one after the other. */
  | { pause: number }
  /** Goes on when the test lets it. */
  | { waitFor: string }
  | { exit: number };

/** Nothing that a test starts stays for longer than this, also when the test itself broke. */
const LONGEST = 10 * 60_000;

const sign = (folder: string, name: string) => join(folder, `${name}.sign`);
export const give = (folder: string, name: string, text = '') => {
  writeFileSync(sign(folder, name), `${text}\n`);
};

/** The text of a sign. A file is there before its text is, so only a line with an end is complete. */
function readSign(file: string): string | undefined {
  const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  return text.endsWith('\n') ? text.slice(0, -1) : undefined;
}

export async function waitFor(folder: string, name: string): Promise<string> {
  const end = Date.now() + LONGEST;
  for (;;) {
    const text = readSign(sign(folder, name));
    if (text !== undefined) return text;
    if (Date.now() >= end) process.exit(99);
    await sleep(20);
  }
}

const ASSISTANT = join(import.meta.dirname, 'helper.ts');

/** Plays the steps in order. `folder` is where the signs between the test and its programs are. */
export async function play(steps: readonly Play[], folder: string): Promise<void> {
  for (const step of steps) {
    if ('print' in step) process.stdout.write(step.print);
    else if ('printBytes' in step) process.stdout.write(Buffer.from(step.printBytes));
    else if ('complain' in step) process.stderr.write(step.complain);
    else if ('write' in step) {
      for (const [name, text] of Object.entries(step.write)) {
        const file = resolve(name);
        mkdirSync(dirname(file), { recursive: true });
        if (text === null) rmSync(file);
        else writeFileSync(file, text);
      }
    } else if ('start' in step) {
      const how = step.orphan ? 'parent' : 'child';
      spawn(process.execPath, [ASSISTANT, folder, step.start, how, step.writes ?? ''], {
        stdio: ['ignore', step.holdsOutput ? 'inherit' : 'ignore', 'ignore'],
        windowsHide: true,
        ...(step.clean ? { env: {} } : {}),
        // Otherwise Node on Windows ends it together with its parent, and nobody would have to stop it.
        detached: true,
      }).unref();
      await waitFor(folder, `${step.start} runs`);
    } else if ('pause' in step) await sleep(step.pause);
    else if ('waitFor' in step) await waitFor(folder, step.waitFor);
    else process.exit(step.exit);
  }
}

/**
 * The number of this call, counting from 0, and what it was given. Two agents can start in the same moment, so
 * making the file takes the number. Counting the files gave both the same one.
 */
export function noteCall(folder: string, call: object): number {
  for (let number = 0; ; number++)
    try {
      writeFileSync(join(folder, `call-${number}.json`), JSON.stringify(call), { flag: 'wx' });
      return number;
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
    }
}

export async function readInput(): Promise<string> {
  const pieces: Buffer[] = [];
  for await (const piece of process.stdin) pieces.push(piece as Buffer);
  return Buffer.concat(pieces).toString('utf8');
}
