// Docker for the tests: a stand-in that answers as the real one does, and real containers where Docker is there.
//
// The computer of a person has containers of others. So a test only stops and removes what it has started
// itself, by the full id that Docker gave back, and the program that is tested does not see any other one.
import { execFile, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { TestContext } from 'vitest';
import { findOnPath } from '../src/programs/index.js';
import { withoutPath } from './claude-code.js';
import { newFolder, programFolder } from './helpers.js';

const DAY = 24 * 3600_000;

/** What the stand-in knows about a container. */
export interface Pretended {
  id: string;
  name: string;
  /** As `docker ps` shows it. One that has ended is not shown there. */
  status: string;
  state: 'running' | 'exited' | 'restarting' | 'paused';
  created: number;
  started: number;
  finished?: number;
  restarts?: number;
  folder?: string;
  port?: number;
}

/** One that runs for two hours at this time. */
export const container = (name: string, now: number, more: Partial<Pretended> = {}): Pretended => ({
  ...{ id: randomBytes(32).toString('hex'), name, status: 'Up 2 hours', state: 'running' },
  ...{ created: now - DAY, started: now - DAY / 12 },
  ...more,
});

const STAND_IN = (folder: string) => `import { appendFileSync, readFileSync } from 'node:fs';
const folder = ${JSON.stringify(folder)};
const [command, ...args] = process.argv.slice(2);
appendFileSync(folder + '/asked.txt', [command, ...args.filter((a) => !a.includes('{{'))].join(' ') + '\\n');
const all = JSON.parse(readFileSync(folder + '/containers.json', 'utf8'));
if (all === null) {
  console.error('error during connect: this error may indicate that the docker daemon is not running');
  process.exit(1);
}
const iso = (time) => (time ? new Date(time).toISOString() : '0001-01-01T00:00:00Z');
if (command === 'ps') {
  for (const { id, status, state } of all) if (state !== 'exited') console.log(id + ' ' + status);
} else if (command === 'inspect') {
  for (const which of args.slice(4)) {
    // One whose id has only the letter f is there, and nobody gets an answer about it.
    const one = all.find(({ id, name }) => !/^f+$/.test(id) && (id === which || name === which));
    if (!one) {
      console.error('Error response from daemon: No such container: ' + which);
      process.exitCode = 1;
      continue;
    }
    const ports = one.port ? { '80/tcp': [{ HostIp: '', HostPort: String(one.port) }] } : {};
    console.log(JSON.stringify([
      one.id, '/' + one.name, one.state, iso(one.created), iso(one.started), iso(one.finished),
      one.restarts ?? 0, one.folder ?? '', ports, one.state === 'running' ? ports : {},
    ]));
  }
} else process.exit(64);
`;

/** A computer on which Docker has these containers. Null means that Docker gives no answer. */
export function dockerStandIn(first: readonly Pretended[] | null) {
  const folder = newFolder('containers');
  const set = (all: readonly Pretended[] | null) => {
    writeFileSync(join(folder, 'containers.json'), JSON.stringify(all));
  };
  set(first);
  return {
    set,
    env: { ...withoutPath(), PATH: programFolder('docker', STAND_IN(folder)) } as NodeJS.ProcessEnv,
    /** Each question so far, without the form of its answer. */
    asked: () => readFileSync(join(folder, 'asked.txt'), 'utf8').trimEnd().split('\n'),
  };
}

const IMAGE = 'redis:7-alpine';
const real = findOnPath('docker');

const options = { encoding: 'utf8', timeout: 120_000, windowsHide: true } as const;

/** What the real Docker answers. */
export const docker = async (...args: string[]): Promise<string> =>
  (await promisify(execFile)(real ?? 'docker', args, options)).stdout.trim();

/** If real containers can be started here. An image that is not there is not fetched for a test. */
export const hasDocker = ((): boolean => {
  if (!real) return false;
  const args = ['image', 'inspect', '--format', '{{.Os}}', IMAGE];
  try {
    return execFileSync(real, args, { ...options, stdio: 'pipe' }).trim() === 'linux';
  } catch {
    return false;
  }
})();

/**
 * Starts a container that is gone when the test is over, also a failed one. `onTestFinished` has to be the one
 * that the test itself got. The one that can be imported takes another test for this one when several run at
 * the same time, and then the container is gone too early.
 */
export async function startContainer(
  onTestFinished: TestContext['onTestFinished'],
  script: string,
  ...more: string[]
): Promise<{ id: string; name: string }> {
  const name = `openspec-autobuild-test-${randomBytes(4).toString('hex')}`;
  const small = ['--pull', 'never', '--memory', '64m', '--cpus', '0.2', '--network', 'none'];
  const what = ['--name', name, IMAGE, 'sh', '-c', script];
  // Docker writes the id there before the container starts, also when its answer comes too late for this test.
  const file = join(newFolder('container'), 'id');
  const idOf = () => (existsSync(file) ? readFileSync(file, 'utf8').trim() : '');
  onTestFinished(async () => {
    if (/^[0-9a-f]{64}$/.test(idOf())) await docker('rm', '--force', idOf());
  });
  await docker('run', '--detach', '--cidfile', file, ...small, ...more, ...what);
  const id = idOf();
  if (!/^[0-9a-f]{64}$/.test(id)) throw new Error(`This is no full id: ${id}`);
  return { id, name };
}

/** The real Docker for a program that is tested, as if it had only these containers. */
export function onlyThese(ids: readonly string[]): NodeJS.ProcessEnv {
  const script = `import { spawnSync } from 'node:child_process';
const args = process.argv.slice(2);
if (!['ps', 'inspect'].includes(args[0])) process.exit(64);
const { status, stdout, stderr } = spawnSync(${JSON.stringify(real)}, args, { encoding: 'utf8', windowsHide: true });
const isOurs = (line) => args[0] !== 'ps' || ${JSON.stringify(ids)}.some((id) => line.startsWith(id));
process.stdout.write(stdout.split('\\n').filter((line) => line && isOurs(line)).map((line) => line + '\\n').join(''));
process.stderr.write(stderr);
process.exitCode = status;
`;
  return { ...withoutPath(), PATH: programFolder('docker', script) };
}
