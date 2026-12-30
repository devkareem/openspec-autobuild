import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { isAbsolute } from 'node:path';
import type { Readable } from 'node:stream';
import { MARK, ProgramTree, type Traces } from './programs.js';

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
  let tree: ProgramTree | undefined;
  let child: ChildProcess;

  const follow = async (): Promise<Ending> => {
    try {
      if (!isAbsolute(file)) throw new Error(`"${file}" is not the full path of a program.`);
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
          resolve();
        });
        // Without a number it was never started. Later errors only say that it could not be ended.
        child.on('error', (error) => {
          if (pid === undefined) reject(error);
        });
      });
      let timer: NodeJS.Timeout | undefined;
      const enough = new Promise((resolve) => (timer = setTimeout(resolve, REST)));
      await Promise.race([closed, enough]);
      clearTimeout(timer);
      stdout?.destroy();
      stderr?.destroy();
      for (const last of flush) last?.();
      return {
        ...{ code: child.exitCode, signal: child.signalCode },
        ...{ errors: errors.join('\n'), stopped },
      };
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      return { code: null, signal: null, errors: [...errors, why].join('\n'), stopped };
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
      if (!tree) return;
      let left: string;
      try {
        left = (await tree.stop()).map(({ pid, name }) => `${pid} (${name})`).join(', ');
      } catch (error) {
        // Without a list, nobody can say what belongs to the session. Only the agent itself is certain.
        const why = error instanceof Error ? error.message.split('\n')[0] : String(error);
        left = `what the agent started, because the programs of this computer could not be listed (${why ?? ''})`;
      }
      child.kill('SIGKILL');
      if (left) onLine(`These programs could not be stopped: ${left}`, 'errors');
      await ended;
    },
  };
}
