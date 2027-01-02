import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { statSync } from 'node:fs';
import { basename, isAbsolute } from 'node:path';
import type { Readable } from 'node:stream';
import type { Program } from './family.js';
import { allPrograms, ProgramTree, thisSystem, withMark, type Traces } from './programs.js';

/** How an agent is started. */
export interface Command {
  /** A full path. With only a name, Windows would look into the folder of the project first. */
  file: string;
  args: string[];
  env: NodeJS.ProcessEnv;
  folder: string;
  /** What it gets to read. */
  input: string;
  /** A longer line is left out, and a note says so. Half of it could show half of a secret, which nobody finds. */
  longestLine?: number;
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
  /** Why programs that it started can still be running. Without this, all of them have ended. */
  unsure: string | undefined;
}

export interface RunningProgram {
  /** How its programs can be found again when this program has ended. */
  readonly traces: Traces;
  readonly ended: Promise<Ending>;
  look: () => Promise<void>;
  stop: (reason: string) => Promise<void>;
}

/** Passes on whole lines, however the pieces arrive. */
function byLine(stream: Readable, onLine: (line: string) => void, longest: number): () => void {
  let pieces: string[] = [];
  let length = 0;
  const add = (piece: string) => {
    length += piece.length;
    if (length <= longest) pieces.push(piece);
    else pieces = ['… This line is left out, because it is too long.'];
  };
  const take = () => {
    const line = pieces.join('');
    pieces = [];
    length = 0;
    return line;
  };
  stream.setEncoding('utf8');
  stream.on('data', (chunk: string) => {
    const [first = '', ...rest] = chunk.split('\n');
    add(first);
    for (const next of rest) {
      onLine(take().replace(/\r$/, ''));
      add(next);
    }
  });
  return () => {
    const last = take();
    if (last) onLine(last);
  };
}

/** Something that the agent started can hold on to its output. This is how long we wait for the rest. */
const REST = 5000;

/** How many letters of the errors are kept. Only whole lines go, because nobody finds half of a secret. */
const KEPT = 64_000;

/** Starts a program and follows it to its end. It never throws: what went wrong is in the ending. */
export function startProgram(
  { file, args, env, folder, input, longestLine = Infinity }: Command,
  mark: string,
  onLine: (line: string, from: 'output' | 'errors') => void,
): RunningProgram {
  const errors: string[] = [];
  let stopped: string | undefined;
  const isStopped = () => stopped !== undefined;
  let unsure: string | undefined;
  let tree: ProgramTree | undefined;
  let child: ChildProcess;
  let giveUp: () => void = () => undefined;
  /** The system cannot end it either, such as when it waits for a disk that is gone. Nobody waits for that. */
  const isStuck = new Promise<void>((resolve) => (giveUp = resolve));

  /** Stops everything that belongs to it, and gives back the names. */
  const stopAll = async (): Promise<string[]> => {
    if (!tree) return [];
    // On macOS, the name is the whole path. That is long, and can have the name of a person in it.
    const nameOf = ({ pid, name }: Program) =>
      `${name.startsWith('/') ? basename(name) : name} (${pid})`;
    unsure = undefined;
    try {
      const { found, left } = await tree.stop();
      if (left.length)
        unsure = `These programs could not be stopped: ${left.map(nameOf).join(', ')}`;
      // Windows itself starts this one beside each program without a window, and ends it.
      return found.filter(({ name }) => name !== 'conhost.exe').map(nameOf);
    } catch (error) {
      unsure = error instanceof Error ? error.message : String(error);
      return [];
    }
  };

  const follow = async (): Promise<Ending> => {
    try {
      if (!isAbsolute(file)) throw new Error(`"${file}" is not the full path of a program.`);
      // Otherwise the system says that the program is not there, although only its folder is missing.
      if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory())
        throw new Error(`The folder ${folder} is not there.`);
      // Nothing starts that nobody could stop. On Windows, the first list also takes a second or two, and
      // later ones are quick.
      await allPrograms();
      if (isStopped()) throw new Error('It was stopped before its start.');
      const startedAfter = Date.now();
      const marked = withMark(file, args, env, mark);
      child = spawn(marked.file, marked.args, {
        ...{ cwd: folder, env: marked.env },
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
          byLine(
            stdout,
            (line) => {
              onLine(line, 'output');
            },
            longestLine,
          ),
        stderr &&
          byLine(
            stderr,
            (line) => {
              errors.push(line);
              let length = errors.reduce((sum, one) => sum + one.length, 0);
              while (errors.length > 1 && length > KEPT) length -= errors.shift()?.length ?? 0;
              onLine(line, 'errors');
            },
            longestLine,
          ),
      ];
      const exited = new Promise<void>((resolve, reject) => {
        child.once('exit', () => {
          tree?.noteThatWeHoldIt();
          resolve();
        });
        // Without a number it was never started. Later errors only say that it could not be ended.
        child.on('error', (error) => {
          if (pid === undefined) reject(error);
        });
      });
      // It may end before it has read everything. How it ended says if that was a failure.
      stdin?.on('error', () => undefined);
      // Without its task it does nothing yet, so everything that it starts later is found. The first byte
      // comes at once, because Claude Code does not wait longer than three seconds for that.
      const task = Buffer.from(input);
      stdin?.write(task.subarray(0, 1));
      const isFollowed = await Promise.race([
        exited.then(() => true),
        tree?.follow().catch(() => false),
      ]);
      if (isFollowed === false) {
        stopped ??= 'Nobody could follow what it starts, so it did not get its task.';
        child.kill('SIGKILL');
      } else stdin?.end(task.subarray(1));
      await Promise.race([exited, isStuck]);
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
      // One that nobody could end must not keep this program from ending.
      stdin?.destroy();
      child.unref();
      for (const last of flush) last?.();
      return {
        ...{ code: child.exitCode, signal: child.signalCode },
        ...{ errors: errors.join('\n'), stopped, left, unsure },
      };
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      const all = [...errors, why].join('\n');
      return { code: null, signal: null, errors: all, stopped, left: [], unsure };
    }
  };
  const ended = follow();

  return {
    get traces() {
      // Also before its start, because this is what stays when this program ends in the first seconds. The
      // mark is enough to find everything then, but only on the same start of the system.
      return tree?.traces ?? { system: thisSystem(), mark, programs: [] };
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
        if (unsure !== undefined) giveUp();
      }
      await ended;
    },
  };
}
