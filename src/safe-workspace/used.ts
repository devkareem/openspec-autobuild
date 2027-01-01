// Which programs use a folder: they stand in it, or have something open in it. Windows moves no folder in which
// somebody does, so nobody has to ask there. Linux and macOS move it all the same, and then such a program goes on
// saving files in it, wherever the folder is by then.
import { readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { basename } from 'node:path';
import { ask } from './listening.js';

interface Program {
  pid: number;
  name: string;
  /** Where it stands, and everything that it has open. */
  places: string[];
}

/** Undefined when it is gone by now, or belongs to somebody else. */
function unlessGone<Value>(read: () => Value): Value | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

const onLinux = (): Program[] =>
  readdirSync('/proc')
    .filter((name) => /^\d+$/.test(name))
    .map((pid) => {
      const open = unlessGone(() => readdirSync(`/proc/${pid}/fd`)) ?? [];
      const links = ['cwd', ...open.map((one) => `fd/${one}`)];
      return {
        pid: Number(pid),
        name: unlessGone(() => readFileSync(`/proc/${pid}/comm`, 'utf8').trim()) ?? '',
        places: links.flatMap(
          (link) => unlessGone(() => readlinkSync(`/proc/${pid}/${link}`)) ?? [],
        ),
      };
    });

/** A line with p begins a program, the one with c has its name, and each one with n a place. */
export function placesFromLsof(text: string): Program[] {
  const all: Program[] = [];
  for (const line of text.split('\n')) {
    const [kind, rest] = [line.charAt(0), line.slice(1)];
    const last = all.at(-1);
    if (kind === 'p') all.push({ pid: Number(rest), name: '', places: [] });
    else if (kind === 'c' && last) last.name = rest;
    else if (kind === 'n') last?.places.push(rest);
  }
  return all;
}

async function onMac(): Promise<Program[]> {
  // It ends with 1 when it could not see everything, such as the programs of somebody else.
  const all = placesFromLsof(await ask('/usr/sbin/lsof', ['-w', '-n', '-P', '-Fpcn'], 1));
  // This program is always there. Without it, the answer says nothing about the others either.
  if (all.some(({ pid }) => pid === process.pid)) return all;
  throw new Error('lsof does not say what the programs of this computer have open.');
}

/**
 * The programs that use this folder, such as "bash (4711)". Nothing on Windows, see above. The system says nothing
 * about the programs of another user. Only this program gives the folder of a copy its name, so the name is enough,
 * and the path to it can be written in any way.
 */
export async function programsIn(folder: string): Promise<string[]> {
  if (process.platform === 'win32') return [];
  const all = process.platform === 'linux' ? onLinux() : await onMac();
  const isIn = (place: string) => place.split('/').includes(basename(folder));
  return all.filter(({ places }) => places.some(isIn)).map(({ pid, name }) => `${name} (${pid})`);
}
