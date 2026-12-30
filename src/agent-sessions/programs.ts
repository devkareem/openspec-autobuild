// Lists the programs of this computer, and ends single ones by their own number.
// Each is compared once more with its start time right before it ends, because numbers are given out again.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, readdirSync, readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { Problem } from '../messages/index.js';
import { SECOND } from './clock.js';
import { Family, isSame, type First, type Member, type Program } from './family.js';
import { askWindows, followInWindows, forgetInWindows } from './windows.js';

const windows = process.platform === 'win32';
const linux = process.platform === 'linux';
const runFile = promisify(execFile);

/**
 * The variable that marks everything a session starts. macOS can show it, also after a parent has ended. On
 * Windows, a group of the system does the same, and on Linux a limit that nobody uses.
 */
export const MARK = 'OPENSPEC_AUTOBUILD_SESSION';

/**
 * Linux passes the limits of a program on to everything that it starts, and nobody can take them off. The
 * one for locks has had no effect since Linux 2.4.25, so an odd number there is a mark that does nothing
 * else. A variable is lost when a program starts another one without it, or writes over it.
 */
const limitOf = (mark: string) =>
  Number.parseInt(createHash('sha256').update(mark).digest('hex').slice(0, 12), 16) + 1;
/** Shells do not agree on the letter for this limit. */
const SET_LIMIT =
  'for o in w x; do if (ulimit -$o "$0") 2>/dev/null; then ulimit -$o "$0"; break; fi; done; exec "$@"';

/** How to start a program so that everything that it starts can be found. It keeps its number. */
export function withMark(
  file: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  mark: string,
): { file: string; args: string[]; env: NodeJS.ProcessEnv } {
  const own = { ...env, [MARK]: mark };
  if (!linux) return { file, args, env: own };
  // Otherwise only the shell would say that it is not there.
  accessSync(file, constants.X_OK);
  const all = ['-c', SET_LIMIT, String(limitOf(mark)), file, ...args];
  return { file: '/bin/sh', args: all, env: own };
}

/** A list of all programs, and the time just before it was made. */
interface Look {
  asked: number;
  list: Program[];
}

/** One program from the files of Linux, or undefined when it has ended. */
function fromProc(pid: number, mark?: string): Program | undefined {
  try {
    const text = readFileSync(`/proc/${pid}/stat`, 'utf8');
    // The name is in brackets and can hold spaces and brackets itself.
    const close = text.lastIndexOf(')');
    const [state, parent, ...rest] = text.slice(close + 2).split(' ');
    if (state === 'Z' || state === 'X') return undefined;
    const name = text.slice(text.indexOf('(') + 1, close);
    return {
      pid,
      parent: Number(parent),
      started: Number(rest[17]),
      name,
      marked: hasMark(pid, mark),
    };
  } catch {
    return undefined;
  }
}

function hasMark(pid: number, mark?: string): boolean {
  if (mark === undefined) return false;
  const read = (name: string) => {
    try {
      return readFileSync(`/proc/${pid}/${name}`, 'utf8');
    } catch {
      // It belongs to somebody else.
      return '';
    }
  };
  // The variable is only for a shell that cannot set the limit.
  const isMarked = new RegExp(`^Max file locks +${limitOf(mark)} `, 'm').test(read('limits'));
  return isMarked || read('environ').split('\0').includes(`${MARK}=${mark}`);
}

const PS = ['-o', 'pid=,ppid=,state=,lstart=,comm='];
const PS_OPTIONS = {
  encoding: 'utf8' as const,
  maxBuffer: 1 << 28,
  env: { ...process.env, LC_ALL: 'C' },
};

async function fromPs(...which: string[]): Promise<Program[]> {
  const { stdout } = await runFile('/bin/ps', [...which, ...PS], PS_OPTIONS);
  return stdout.split('\n').flatMap((line) => {
    const [, pid, parent, state, started, name = ''] =
      /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\w+\s+\w+\s+\d+\s+[\d:]+\s+\d+)\s+(.*)$/.exec(line) ?? [];
    if (started === undefined || state?.startsWith('Z')) return [];
    return [{ pid: Number(pid), parent: Number(parent), started: Date.parse(started), name }];
  });
}

/** On macOS, ps can show the variables of a program behind its command. Without that, its parent has to do. */
async function markedOnMac(mark?: string): Promise<Set<number>> {
  if (mark === undefined) return new Set();
  const args = ['-A', '-E', '-ww', '-o', 'pid=,command='];
  const text = await runFile('/bin/ps', args, PS_OPTIONS).then(
    ({ stdout }) => stdout,
    () => '',
  );
  const lines = text.split('\n').filter((line) => line.split(' ').includes(`${MARK}=${mark}`));
  return new Set(lines.map((line) => Number.parseInt(line, 10)));
}

/**
 * Without a list of all programs, nobody can stop a session, or know that it has ended. So nothing goes on
 * then, and there is only this one answer to it.
 */
async function certain<Value>(answer: Promise<Value>): Promise<Value> {
  try {
    return await answer;
  } catch (error) {
    const why = error instanceof Error ? error.message.split('\n')[0] : String(error);
    throw new Problem(
      `The programs of this computer cannot be listed, so nobody can tell if everything of a session has ended: ${why ?? ''}`,
      windows
        ? 'Make sure that Windows PowerShell can start, and that "Add-Type" is allowed in it. Rules of a company can forbid that. Without it, no session can run here. Then start the run again.'
        : 'Make sure that "ps" works in the terminal, and start the run again.',
    );
  }
}

/** For whoever has to go on after a session, and cannot. */
export const notEnded = (why: string) =>
  new Problem(
    `A session is over, but programs that it had started can still be running. ${why}`,
    'End them yourself, or restart the computer. Then start the run again. It goes on where it stopped.',
  );

/** Every running program. With a mark, those that carry it are marked where the system can tell. */
export const allPrograms = (mark?: string): Promise<Look> =>
  // An agent that could not be opened has an empty one, and nothing belongs to it.
  certain(listed(mark === '' ? undefined : mark));

async function listed(mark?: string): Promise<Look> {
  if (windows) return askWindows(mark);
  const asked = Date.now();
  if (!linux) {
    const [list, marked] = await Promise.all([fromPs('-e'), markedOnMac(mark)]);
    return { asked, list: list.map((one) => ({ ...one, marked: marked.has(one.pid) })) };
  }
  const numbers = readdirSync('/proc').filter((name) => /^\d+$/.test(name));
  return { asked, list: numbers.flatMap((pid) => fromProc(Number(pid), mark) ?? []) };
}

/**
 * Ends these programs and lists those that are there then. Each is ended only when it is still the one
 * with this start time. Tells when it ended, where that matters.
 */
export async function endPrograms(
  programs: readonly Program[],
  mark?: string,
): Promise<Look & { ended: Map<Program, number> }> {
  if (windows) return certain(askWindows(mark, programs));
  await signal(programs, 'SIGKILL');
  let now = await allPrograms(mark);
  // The system needs a moment for it.
  const isThere = () => programs.some((p) => now.list.some((one) => isSame(one, p)));
  for (let tries = 0; tries < 50 && isThere(); tries++) {
    await sleep(20);
    now = await allPrograms(mark);
  }
  return { ...now, ended: new Map() };
}

/** Sends a signal to each program that is still the same one. */
async function signal(programs: readonly Program[], name: 'SIGSTOP' | 'SIGKILL'): Promise<void> {
  for (const { pid, started } of programs) {
    const now = linux
      ? fromProc(pid)
      : (await fromPs('-p', String(pid)).catch(() => [])).find((program) => program.pid === pid);
    if (now?.started !== started) continue;
    try {
      process.kill(pid, name);
    } catch {
      // It has just ended, or belongs to somebody else. The next list shows which.
    }
  }
}

/** What has to be known to find the programs of a session again, also when this program has ended. */
export interface Traces {
  /** Changes when Linux starts anew. The start times of its programs begin at zero then. */
  system: string;
  mark: string;
  programs: Member[];
  /** Not on Linux, where the mark shows everything, and where start times have another unit. */
  first?: First;
}

function thisSystem(): string {
  if (!linux) return '';
  try {
    return readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
  } catch {
    return '';
  }
}

/** If the numbers in the traces can still be those of the same programs. */
export const isSameSystem = ({ system }: { system: string }) => system === thisSystem();

/** A program, and a time at which it certainly had its number. */
export interface Owner {
  system: string;
  pid: number;
  /** In milliseconds since 1970. */
  at: number;
  /** Its exact start time on Linux, which counts in another unit. */
  started: number | undefined;
}

const LOADED = Date.now();
export const thisProgram = (): Owner => ({
  system: thisSystem(),
  pid: process.pid,
  at: LOADED,
  started: linux ? fromProc(process.pid)?.started : undefined,
});

/**
 * Whoever has the number and was started before that time is the same program, because nobody else could
 * have the number then. How long a program needs to start does not matter for this, and on a busy computer
 * that can be long.
 */
export const isStillRunning = ({ pid, at, started }: Owner, list: readonly Program[]) =>
  list.some((one) => one.pid === pid && (linux ? one.started === started : one.started <= at));

/** A program that we started, with everything that it started. */
export class ProgramTree {
  readonly #family: Family;
  readonly #mark: string;
  readonly #isOurs: () => boolean;
  /** Not on Linux, where the mark shows everything, and where start times have another unit. */
  #first: First | undefined;

  /**
   * Begins with the first program, which was started after this time, or with the programs that were known
   * before. `isOurs` says if we still hold on to the first one, so that its number cannot be given out.
   */
  constructor(
    from: { pid: number; startedAfter: number } | readonly Member[],
    mark: string,
    isOurs: () => boolean,
    first?: First,
  ) {
    const system = { orphansKeepParent: windows };
    this.#first = first;
    if ('pid' in from) {
      this.#family = new Family(from.pid, system);
      const now = Date.now();
      // Windows is exact, and has to be: there, a child of whoever had the number before still names it.
      // Elsewhere a program loses a parent that has ended, and its start is only known to about a second.
      const startedAfter = from.startedAfter - (windows ? 0 : 2 * SECOND);
      if (!linux) this.#first = { ...from, startedAfter, startedBefore: now, heldUntil: now };
    } else this.#family = new Family(from, system);
    this.#mark = mark;
    this.#isOurs = isOurs;
  }

  /**
   * Lets the system remember what the first program starts. It may not start anything before that, because
   * something that has lost its parent could not be found. False when the system cannot do it.
   */
  async follow(): Promise<boolean> {
    if (!windows || !this.#first) return true;
    const { pid, startedAfter, startedBefore } = this.#first;
    return followInWindows(this.#mark, pid, startedAfter, startedBefore);
  }

  async forget(): Promise<void> {
    if (windows) await forgetInWindows(this.#mark);
  }

  /** We still hold on to the first program. In the moment in which we learn of its end, that is still so. */
  noteThatWeHoldIt(): void {
    if (this.#first) this.#first = { ...this.#first, heldUntil: Date.now() };
  }

  get traces(): Traces {
    if (this.#isOurs()) this.noteThatWeHoldIt();
    return {
      ...{ system: thisSystem(), mark: this.#mark, programs: [...this.#family.members] },
      ...(this.#first ? { first: this.#first } : {}),
    };
  }

  /** Stops what is left of a session from before. Gives back what could not be stopped. */
  static async stopLeft(traces: Traces): Promise<Program[]> {
    if (!isSameSystem(traces)) return [];
    const { programs, mark, first } = traces;
    return (await new ProgramTree(programs, mark, () => false, first).stop()).left;
  }

  async look(): Promise<Program[]> {
    return this.#learn(await allPrograms(this.#mark));
  }

  #learn({ asked, list }: Look): Program[] {
    const isOurs = this.#isOurs();
    if (!isOurs && this.#first) this.#family.learnFrom(this.#first, list, asked);
    this.#family.learn(list, asked, isOurs);
    return this.#family.running(list);
  }

  /** Ends all of them. Gives back those that it found, and those that are still there. */
  async stop(): Promise<{ found: Program[]; left: Program[] }> {
    if (!windows) {
      // Nobody can start another program, or end and lose its children, once all of them stand still.
      const still = new Set<string>();
      for (let round = 0; round < 50; round++) {
        const moving = (await this.look()).filter((p) => !still.has(`${p.pid} ${p.started}`));
        if (moving.length === 0) break;
        await signal(moving, 'SIGSTOP');
        for (const program of moving) still.add(`${program.pid} ${program.started}`);
      }
    }
    const found = await this.look();
    let left = found;
    for (let round = 0; left.length > 0 && round < 10; round++) {
      if (round > 1) await sleep(100 * round);
      const { ended, ...now } = await endPrograms(left, this.#mark);
      for (const [program, time] of ended) this.#family.endedAt(program, time);
      left = this.#learn(now);
    }
    return { found, left };
  }
}
