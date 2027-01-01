// The programs of this computer that wait for others on a port, such as a web server or a database. It only
// looks. Each system has its own way to tell, and none of them needs special rights for the person's own.
import { readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { allPrograms } from '../agent-sessions/index.js';
import { run, whyItFailed } from '../programs/index.js';

export interface Listener {
  /** Undefined when the system does not say who it is, as on Linux for programs of somebody else. */
  program: { pid: number; started: number; name: string } | undefined;
  ports: number[];
  /** On Linux, what the system knows each open port by. */
  sockets: string[];
}

export interface Listening {
  all: Listener[];
  /** If this one from an earlier look still runs, also when it closed its port. */
  isThere: (listener: Listener) => boolean;
}

interface Open {
  port: number;
  pid: number | undefined;
  socket?: string;
}

/** What a program of the system answers. */
export async function ask(file: string, args: string[], alsoFine = 0): Promise<string> {
  const answer = await run(file, args, { cwd: homedir(), env: { ...process.env, LC_ALL: 'C' } });
  if (answer.code === 0 || answer.code === alsoFine) return answer.out;
  throw new Error(whyItFailed(answer));
}

/** Windows translates the word for the state. But only one that waits has nobody at the other end. */
export const fromNetstat = (text: string): Open[] =>
  text.split('\n').flatMap((line) => {
    const [, port, pid] =
      /^\s*TCP\s+\S+:(\d+)\s+(?:0\.0\.0\.0|\[::\]):0\s+\S.*?\s(\d+)\s*$/.exec(line) ?? [];
    return port === undefined ? [] : [{ port: Number(port), pid: Number(pid) }];
  });

/** A line with p names the program, and the lines with n behind it its ports. */
export function fromLsof(text: string): Open[] {
  let pid: number | undefined;
  return text.split('\n').flatMap((line) => {
    if (line.startsWith('p')) pid = Number(line.slice(1));
    const port = /^n.*:(\d+)$/.exec(line)?.[1];
    return port === undefined ? [] : [{ port: Number(port), pid }];
  });
}

/** The tables of Linux have the port in hexadecimal digits, and 0A for one that waits. */
export const fromTable = (text: string): { port: number; socket: string }[] =>
  text.split('\n').flatMap((line) => {
    const [, local = '', , state, , , , , , socket = ''] = line.trim().split(/\s+/);
    return state === '0A'
      ? [{ port: Number.parseInt(local.split(':').at(-1) ?? '', 16), socket }]
      : [];
  });

/** Who has which socket, for the programs of this person. The one with the lowest number is the first one. */
function ownersOfSockets(): Map<string, number> {
  const owners = new Map<string, number>();
  const pids = readdirSync('/proc').filter((name) => /^\d+$/.test(name));
  for (const pid of pids.map(Number).sort((a, b) => a - b))
    try {
      for (const name of readdirSync(`/proc/${pid}/fd`)) {
        const socket = /^socket:\[(\d+)\]$/.exec(readlinkSync(`/proc/${pid}/fd/${name}`))?.[1];
        if (socket !== undefined && !owners.has(socket)) owners.set(socket, pid);
      }
    } catch {
      // It has just ended, or belongs to somebody else.
    }
  return owners;
}

function onLinux(): Open[] {
  const read = (name: string) => {
    try {
      return readFileSync(`/proc/net/${name}`, 'utf8');
    } catch {
      // A computer without the newer kind of addresses does not have the second one.
      return '';
    }
  };
  const open = ['tcp', 'tcp6'].flatMap((name) => fromTable(read(name)));
  const owners = ownersOfSockets();
  return open.map((one) => ({ ...one, pid: owners.get(one.socket) }));
}

async function openPorts(): Promise<Open[]> {
  if (process.platform === 'linux') return onLinux();
  if (process.platform === 'win32') {
    const system = process.env.SystemRoot ?? 'C:\\Windows';
    return fromNetstat(await ask(join(system, 'System32/netstat.exe'), ['-ano']));
  }
  // It ends with 1 when there is none.
  return fromLsof(await ask('/usr/sbin/lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-Fpn'], 1));
}

/** Every program that listens now, apart from this one. */
export async function listening(): Promise<Listening> {
  const open = await openPorts();
  // Asked second, so that everybody who listens is in this list, unless it has just ended.
  const { list } = await allPrograms();
  const found = new Map<string, Listener>();
  for (const { port, pid, socket } of open) {
    const program = list.find((one) => one.pid === pid);
    if (pid === process.pid || (pid !== undefined && !program)) continue;
    const key = String(pid ?? `socket ${socket ?? ''}`);
    const listener = found.get(key) ?? {
      program: program && { pid: program.pid, started: program.started, name: program.name },
      ...{ ports: [], sockets: [] },
    };
    if (!listener.ports.includes(port)) listener.ports.push(port);
    if (socket !== undefined) listener.sockets.push(socket);
    found.set(key, listener);
  }
  const sockets = new Set(open.map(({ socket }) => socket));
  return {
    all: [...found.values()],
    isThere: ({ program, sockets: own }) =>
      own.some((socket) => sockets.has(socket)) ||
      (program !== undefined &&
        list.some(({ pid, started }) => pid === program.pid && started === program.started)),
  };
}
