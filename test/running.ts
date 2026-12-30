import { allPrograms } from '../src/agent-sessions/programs.js';
import { waitFor } from './scripted-agent/play.js';

/**
 * If a program that a scripted agent started is still running. Windows may have given its number to
 * another program since. That one was started later than the time at which the first one spoke.
 */
export async function stillRunning(folder: string, name: string): Promise<boolean> {
  const { pid, at } = await spokeAs(folder, name);
  const now = (await allPrograms()).list.find((program) => program.pid === pid);
  // Linux counts start times in another unit. It gives a number out again only after all others.
  return now !== undefined && (process.platform === 'linux' || now.started <= at);
}

/** The number of such a program, and a time at which it was certainly running. */
export async function spokeAs(folder: string, name: string): Promise<{ pid: number; at: number }> {
  const text = await waitFor(folder, `${name} runs`);
  const [, pid, at] = /^(\d+) (\d+)$/.exec(text) ?? [];
  if (pid === undefined) throw new Error(`${name} said "${text}" and not its number and the time.`);
  return { pid: Number(pid), at: Number(at) };
}
