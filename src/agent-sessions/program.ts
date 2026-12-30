import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import type { Readable } from 'node:stream';
import type { Program } from './family.js';
import { MARK, prepareToFollow, ProgramTree, type Traces } from './programs.js';

/** How an agent is started. */
export interface Command {
  /** A full path. With only a name, Windows would look into the folder of the project first. */
  file: string;
  args: string[];
  env: NodeJS.ProcessEnv;
  folder: string;
  /** What it gets to read. */
  input: string;
}

/** How a program ended. */
export interface Ending {
  code: number | null;
  signal: NodeJS.Signals | null;
  /** The last lines that it printed as errors, or why it could not be started. */
  errors: string;
  /** Why it was stopped by us. */
  stopped: string | undefined;
  /** Programs that went on after it had ended by itself. They were stopped then. */
  left: string[];
}

export interface RunningProgram {
  /** How its programs can be found again when this program has ended. */
  readonly traces: Traces;
  readonly ended: Promise<Ending>;
  look: () => Promise<void>;
  stop: (reason: string) => Promise<void>;
}

/** Passes on whole lines, however the pieces arrive. */
function byLine(stream: Readable, onLine: (line: string) => void): () => void {
  let pieces: string[] = [];
  stream.setEncoding('utf8');
  stream.on('data', (chunk: string) => {
    const [first = '', ...rest] = chunk.split('\n');
    pieces.push(first);
    for (const next of rest) {
      onLine(pieces.join('').replace(/\r$/, ''));
      pieces = [next];
    }
  });
  return () => {
    const last = pieces.join('');
    pieces = [];
    if (last) onLine(last);
  };
}

/** Something that the agent started can hold on to its output. This is how long we wait for the rest. */
const REST = 5000;

/** How many letters of the errors are kept. Only whole lines go, because nobody finds half of a secret. */
const KEPT = 64_000;

/** Starts a program and follows it to its end. It never throws: what went wrong is in the ending. */
export function startProgram(
  { file, args, env, folder, input }: Command,
  mark: string,
  onLine: (line: string, from: 'output' | 'errors') => void,
): RunningProgram {
  const errors: string[] = [];
  let stopped: string | undefined;
  const isStopped = () => stopped !== undefined;
  let tree: ProgramTree | undefined;
  let child: ChildProcess;

  /** Stops everything that belongs to it, and gives back the names. */
  const stopAll = async (): Promise<string[]> => {
    if (!tree) return [];
    const nameOf = ({ pid, name }: Program) => `${name} (${pid})`;
    try {
      const { found, left } = await tree.stop();
      if (left.length)
        onLine(`These programs could not be stopped: ${left.map(nameOf).join(', ')}`, 'errors');
      // Windows itself starts this one beside each program without a window, and ends it.
      return found.filter(({ name }) => name !== 'conhost.exe').map(nameOf);
    } catch (error) {
      // Without a list, nobody can say what belongs to the session. Only the agent itself is certain.
      const why = error instanceof Error ? error.message.split('\n')[0] : String(error);
      onLine(
        `What the agent started could not be stopped, because the programs of this computer could not be listed (${why ?? ''}).`,
        'errors',
      );
      return [];
    }
  };

  const follow = async (): Promise<Ending> => {
    try {
      if (!isAbsolute(file)) throw new Error(`"${file}" is not the full path of a program.`);
      // Otherwise the system says that the program is not there, although only its folder is missing.
      if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory())
        throw new Error(`The folder ${folder} is not there.`);
      // When it fails, looks can still find what belongs to the session.
      await prepareToFollow().catch(() => undefined);
      if (isStopped()) throw new Error('It was stopped before its start.');
      const startedAfter = Date.now();
      child = spawn(file, args, {
        cwd: folder,
        env: { ...env, [MARK]: mark },
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      const { stdin, stdout, stderr, pid } = child;
      const closed = once(child, 'close').catch(() => undefined);
      if (pid !== undefined)
        tree = new ProgramTree(
          { pid, startedAfter },
          mark,
          () => child.exitCode === null && child.signalCode === null,
        );
      void tree?.follow().catch(() => undefined);
      const flush = [
        stdout &&
          byLine(stdout, (line) => {
            onLine(line, 'output');
          }),
        stderr &&
          byLine(stderr, (line) => {
            errors.push(line);
            let length = errors.reduce((sum, one) => sum + one.length, 0);
            while (errors.length > 1 && length > KEPT) length -= errors.shift()?.length ?? 0;
            onLine(line, 'errors');
          }),
      ];
      // It may end before it has read everything. How it ended says if that was a failure.
      stdin?.on('error', () => undefined);
      stdin?.end(input);
      await new Promise<void>((resolve, reject) => {
        child.once('exit', () => {
          tree?.noteThatWeHoldIt();
          resolve();
        });
        // Without a number it was never started. Later errors only say that it could not be ended.
        child.on('error', (error) => {
          if (pid === undefined) reject(error);
        });
      });
      // It has ended only when everything has ended that it started. Otherwise that would go on beside
      // whatever comes next.
      const found = await stopAll();
      const left = isStopped() ? [] : found;
      void tree?.forget().catch(() => undefined);
      let timer: NodeJS.Timeout | undefined;
      const enough = new Promise((resolve) => (timer = setTimeout(resolve, REST)));
      await Promise.race([closed, enough]);
      clearTimeout(timer);
      stdout?.destroy();
      stderr?.destroy();
      for (const last of flush) last?.();
      return {
        ...{ code: child.exitCode, signal: child.signalCode },
        ...{ errors: errors.join('\n'), stopped, left },
      };
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      return { code: null, signal: null, errors: [...errors, why].join('\n'), stopped, left: [] };
    }
  };
  const ended = follow();

  return {
    get traces() {
      return tree?.traces ?? { system: '', mark, programs: [] };
    },
    ended,
    look: async () => {
      await tree?.look();
    },
    stop: async (reason) => {
      stopped ??= reason;
      // Without a tree it was not started yet, and will not be.
      if (tree) {
        await stopAll();
        child.kill('SIGKILL');
      }
      await ended;
    },
  };
}
