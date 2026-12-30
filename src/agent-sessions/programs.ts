// Lists the programs of this computer, and ends single ones by their own number.
// Each is compared once more with its start time right before it ends, because numbers are given out again.
import { execFile } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { Family, type Program } from './family.js';

const windows = process.platform === 'win32';
const linux = process.platform === 'linux';
const runFile = promisify(execFile);

/** The variable that marks everything a session starts. Linux can show it, also after a parent has ended. */
export const MARK = 'OPENSPEC_AUTOBUILD_SESSION';

/** The full path, because Windows would look into the current folder first. */
const POWERSHELL = join(
  process.env.SystemRoot ?? 'C:\\Windows',
  'System32/WindowsPowerShell/v1.0/powershell.exe',
);

/** The lines that a script prints. A very busy computer gets a second and a third chance. */
async function powershell(script: string): Promise<string[]> {
  for (let tries = 1; ; tries++)
    try {
      const { stdout } = await runFile(
        POWERSHELL,
        ['-NoProfile', '-NonInteractive', '-Command', script],
        { windowsHide: true, maxBuffer: 1 << 28 },
      );
      return stdout.split(/\r?\n/).filter(Boolean);
    } catch (error) {
      const { stderr = '', message } = error as Error & { stderr?: string };
      const [why] = stderr.trim().split('\n');
      if (tries === 3) throw new Error(why === '' ? message : why, { cause: error });
    }
}

/** A list of all programs, and the time just before it was made. */
interface Look {
  asked: number;
  list: Program[];
}

const LIST = `
"asked $([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())"
Get-CimInstance -ErrorAction Stop -Query 'SELECT ProcessId, ParentProcessId, CreationDate, Name FROM Win32_Process' |
  Where-Object { $_.CreationDate } | ForEach-Object {
    "$($_.ProcessId) $($_.ParentProcessId) $(([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds()) $($_.Name)" }`;

/**
 * PowerShell calls everything a failure when its last command failed, also when that was handled. So the
 * list always comes behind this.
 * While the handle is open, Windows cannot give the number to another program. So look first, then end.
 */
const end = (programs: readonly Program[]) => `
foreach ($one in ${programs.map(({ pid, started }) => `'${pid} ${started}'`).join(', ')}) {
  try {
    $id, $started = $one -split ' '
    $program = [Diagnostics.Process]::GetProcessById([int]$id)
    $null = $program.Handle
    if (([DateTimeOffset]$program.StartTime).ToUnixTimeMilliseconds() -ne [long]$started) { continue }
    $program.Kill()
    $null = $program.WaitForExit(5000)
    "ended $id $(([DateTimeOffset]$program.ExitTime).ToUnixTimeMilliseconds())"
  } catch { }
}`;

function readList(lines: readonly string[]): Look {
  const list = lines.flatMap((line) => {
    const [, pid, parent, started, name = ''] = /^(\d+) (\d+) (-?\d+) (.*)$/.exec(line) ?? [];
    return pid === undefined
      ? []
      : [{ pid: Number(pid), parent: Number(parent), started: Number(started), name }];
  });
  const asked = lines.find((line) => line.startsWith('asked '))?.slice('asked '.length);
  if (asked === undefined || list.length === 0) throw new Error('Windows named no programs.');
  return { asked: Number(asked), list };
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
  try {
    return readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0').includes(`${MARK}=${mark}`);
  } catch {
    // It belongs to somebody else.
    return false;
  }
}

async function fromPs(...which: string[]): Promise<Program[]> {
  const { stdout } = await runFile('ps', [...which, '-o', 'pid=,ppid=,state=,lstart=,comm='], {
    env: { ...process.env, LC_ALL: 'C' },
    maxBuffer: 1 << 28,
  });
  return stdout.split('\n').flatMap((line) => {
    const [, pid, parent, state, started, name = ''] =
      /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\w+\s+\w+\s+\d+\s+[\d:]+\s+\d+)\s+(.*)$/.exec(line) ?? [];
    if (started === undefined || state?.startsWith('Z')) return [];
    return [{ pid: Number(pid), parent: Number(parent), started: Date.parse(started), name }];
  });
}

/** Every running program. With a mark, those that carry it are marked where the system can tell. */
export async function allPrograms(mark?: string): Promise<Look> {
  if (windows) return readList(await powershell(LIST));
  const asked = Date.now();
  if (!linux) return { asked, list: await fromPs('-e') };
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
  const ended = new Map<Program, number>();
  if (!windows) {
    await signal(programs, 'SIGKILL');
    let now = await allPrograms(mark);
    // The system needs a moment for it.
    for (let tries = 0; tries < 50 && programs.some((p) => isIn(now.list, p)); tries++) {
      await sleep(20);
      now = await allPrograms(mark);
    }
    return { ...now, ended };
  }
  // A command line holds about 1,000 of them. The next round takes the rest.
  const lines = await powershell(`${end(programs.slice(0, 500))}\n${LIST}`);
  for (const line of lines) {
    const [, pid, time] = /^ended (\d+) (\d+)$/.exec(line) ?? [];
    const program = programs.find((p) => p.pid === Number(pid));
    if (program && time !== undefined) ended.set(program, Number(time));
  }
  return { ...readList(lines), ended };
}

const isIn = (list: readonly Program[], { pid, started }: Program) =>
  list.some((program) => program.pid === pid && program.started === started);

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

/** A program that we started, with everything that it started. */
export class ProgramTree {
  readonly #family: Family;
  readonly #mark: string;
  readonly #isOurs: () => boolean;

  /** `isOurs` says if we still hold on to the first program, so that its number cannot be given out. */
  constructor(pid: number, mark: string, isOurs: () => boolean) {
    this.#family = new Family(pid, { orphansKeepParent: windows });
    this.#mark = mark;
    this.#isOurs = isOurs;
  }

  async look(): Promise<Program[]> {
    return this.#learn(await allPrograms(this.#mark));
  }

  #learn({ asked, list }: Look): Program[] {
    this.#family.learn(list, asked, this.#isOurs());
    return this.#family.running(list);
  }

  /** Ends all of them, and gives back those that are still there. */
  async stop(): Promise<Program[]> {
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
    let left = await this.look();
    for (let round = 0; left.length > 0 && round < 10; round++) {
      if (round > 1) await sleep(100 * round);
      const { ended, ...now } = await endPrograms(left, this.#mark);
      for (const [program, time] of ended) this.#family.endedAt(program, time);
      left = this.#learn(now);
    }
    return left;
  }
}
