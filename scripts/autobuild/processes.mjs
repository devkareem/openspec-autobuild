// Finds and stops a program with everything it started, and nothing else.
//
// Windows remembers only the number of a parent, and gives numbers out again when a program ends.
// So a stranger can look like a child. A real child is never older than its parent, and that is
// what this file checks. "taskkill /T", and "kill" and "timeout" in Git Bash, are not used here.
import { spawnSync } from 'node:child_process';
import { constants, setPriority } from 'node:os';

const LIST = `Get-CimInstance Win32_Process | Where-Object { $_.CreationDate } | ForEach-Object {
  [pscustomobject]@{ pid = $_.ProcessId; parent = $_.ParentProcessId; name = $_.Name; command = [string]$_.CommandLine
    started = ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() } } | ConvertTo-Json -Compress`;

/** Every running program. Elsewhere than on Windows, a lost child gets a new parent, so age does not matter. */
export function programs() {
  if (process.platform === 'win32') {
    // Something always runs, so an empty list is a failed question. Then nothing would be ended.
    for (let tries = 0; tries < 3; tries++) {
      const { stdout } = spawnSync(
        'powershell',
        ['-NoProfile', '-NonInteractive', '-Command', LIST],
        { encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true },
      );
      if (stdout?.trim()) return JSON.parse(stdout);
    }
    return [];
  }
  const { stdout } = spawnSync('ps', ['-eo', 'pid=,ppid=,args='], { encoding: 'utf8' });
  return (stdout ?? '')
    .split('\n')
    .map((line) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line))
    .filter(Boolean)
    .map(([, pid, parent, command]) => ({
      pid: Number(pid),
      parent: Number(parent),
      name: '',
      command,
      started: 0,
    }));
}

/** A program and everything it started, also through others. */
export function family(list, pid) {
  const found = list.filter((p) => p.pid === pid);
  for (const parent of found) {
    for (const p of list) {
      if (p.parent === parent.pid && p.started >= parent.started && !found.includes(p))
        found.push(p);
    }
  }
  return found;
}

/** Ends a program and everything it started, each by its own number. Returns what it ended. */
export function stopFamily(pid) {
  const ended = [];
  const end = (p) => {
    if (p.pid === process.pid) return;
    try {
      process.kill(p.pid, 'SIGKILL');
    } catch {
      // It ended by itself.
    }
    ended.push({ ...p, until: Date.now() });
  };
  const first = family(programs(), pid);
  if (first.length === 0) return ended;
  first.forEach(end);
  // Somebody may have started one more in the meantime.
  for (let round = 0; round < 3; round++) {
    const list = programs();
    const late = list.filter((p) =>
      ended.some((e) => e.pid === p.parent && p.started >= e.started && p.started <= e.until),
    );
    if (late.length === 0) break;
    late.flatMap((p) => family(list, p.pid)).forEach(end);
  }
  return ended;
}

/**
 * Lets every other program on this computer go first when all of them want to work at the same time. Whatever this
 * one starts gets the same priority, and what it starts as well.
 */
export const giveWay = () => setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
