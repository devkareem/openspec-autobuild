// Runs a command on a copy of the project in an own Linux container, which removes itself afterward.
//
//   pnpm autobuild:linux                 runs "pnpm check"
//   pnpm autobuild:linux pnpm exec vitest run src/project-scan
//
// Docker is not started here, and no other container is touched.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const LABEL = 'openspec-autobuild';
const IMAGE = 'node:22-bookworm';

/** Whose container it is. The run names its folder to every change and session that it starts. */
export const labelOf = (run = process.env.AUTOBUILD_RUN || resolve('.')) =>
  `${LABEL}=${run.replaceAll('\\', '/').toLowerCase()}`;

/** The project as it is now, with new files and without ignored ones. The real index stays as it is. */
function treeOfNow(id) {
  const index = join(tmpdir(), `${LABEL}-${id}.index`);
  const git = (...args) => {
    const r = spawnSync('git', args, {
      encoding: 'utf8',
      env: { ...process.env, GIT_INDEX_FILE: index },
    });
    if (r.status !== 0) throw new Error(`git ${args[0]}: ${r.stderr.trim()}`);
    return r.stdout.trim();
  };
  try {
    git('read-tree', 'HEAD');
    git('add', '-A');
    return git('write-tree');
  } finally {
    rmSync(index, { force: true });
  }
}

const inside = (pnpm, minutes) => `set -e
npm install --global --silent --no-fund --no-audit ${pnpm}
mkdir /home/node/project && cd /home/node/project && tar x && chown -R node:node .
export HOME=/home/node CI=1 FORCE_COLOR=0
exec timeout -k 30 ${minutes}m runuser -u node -- bash -c '
  set -e
  git init --quiet -b main .
  git add -A
  git -c user.name=Test -c user.email=test@example.com commit --quiet -m "A copy for the Linux test"
  pnpm install --frozen-lockfile
  bash -c "$LINE"'`;

/** @returns {Promise<{ checked: boolean, ok: boolean, out: string }>} */
export async function runInLinux(line = 'pnpm check', { minutes = 25, print } = {}) {
  const docker = spawnSync('docker', ['info', '--format', '{{.OSType}}'], {
    encoding: 'utf8',
    timeout: 60_000,
    windowsHide: true,
  });
  if (docker.stdout?.trim() !== 'linux')
    return {
      checked: false,
      ok: false,
      out: 'Docker is not running, so nothing was tested on Linux.',
    };

  const id = randomBytes(4).toString('hex');
  const name = `${LABEL}-${id}`;
  const { packageManager } = JSON.parse(readFileSync('package.json', 'utf8'));
  const files = spawn('git', ['archive', '--format=tar', treeOfNow(id)], { windowsHide: true });
  const child = spawn(
    'docker',
    [
      ...['run', '--rm', '--interactive', '--init', '--name', name, '--label', labelOf()],
      // Containers of others go first when all of them want to work at the same time.
      ...['--memory', '6g', '--cpus', '6', '--cpu-shares', '256', '--env', 'LINE', IMAGE],
      ...['bash', '-c', inside(packageManager.split('+')[0], minutes)],
    ],
    { windowsHide: true, env: { ...process.env, LINE: line } },
  );
  child.stdin.on('error', () => {});
  files.stdout.pipe(child.stdin);
  let out = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => {
      out = (out + chunk).slice(-60_000);
      print?.(chunk);
    });
  }
  // The container ends by itself. This is for the case that it does not.
  const timer = setTimeout(
    () => {
      out += `\nStopped after ${minutes + 15} minutes.`;
      spawnSync('docker', ['rm', '--force', name], { windowsHide: true });
      child.kill();
    },
    (minutes + 15) * 60_000,
  );
  const code = await new Promise((resolve) => {
    child.on('error', () => resolve(-1));
    child.on('close', resolve);
  });
  clearTimeout(timer);
  if (code === 124) out += `\nThe command did not end within ${minutes} minutes.`;
  return { checked: true, ok: code === 0, out };
}

/** Removes the containers of the run in this folder that are still there, for a stop at once. */
export function removeOwn() {
  const { stdout } = spawnSync(
    'docker',
    ['ps', '--quiet', '--filter', `label=${labelOf(resolve('.'))}`],
    {
      encoding: 'utf8',
      timeout: 60_000,
      windowsHide: true,
    },
  );
  const ids = (stdout ?? '').split(/\s+/).filter(Boolean);
  if (ids.length) spawnSync('docker', ['rm', '--force', ...ids], { windowsHide: true });
  return ids.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const line = process.argv.slice(2).join(' ') || undefined;
  const { checked, ok, out } = await runInLinux(line, { print: (t) => process.stdout.write(t) });
  if (!checked) console.error(out);
  process.exitCode = ok ? 0 : 1;
}
