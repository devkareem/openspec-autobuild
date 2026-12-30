import { allPrograms } from '../src/agent-sessions/programs.js';
import { waitFor } from './scripted-agent/play.js';

/**
 * If a program that a scripted agent started is still running. Windows may have given its number to
 * another program since, so there the start time counts too.
 */
export async function stillRunning(folder: string, name: string): Promise<boolean> {
  const [pid, started = 0] = (await waitFor(folder, `${name} runs`)).split(' ').map(Number);
  const now = (await allPrograms()).list.find((program) => program.pid === pid);
  if (process.platform !== 'win32') return now !== undefined;
  return now !== undefined && Math.abs(now.started - started) < 1000;
}
