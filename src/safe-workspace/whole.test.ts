// A scripted session works in the copy of a project, while the person goes on in the project itself and a
// container of theirs goes down.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, type TestContext } from 'vitest';
import { branches, copyOf, newProject } from '../../test/copies.js';
import {
  container,
  docker,
  dockerStandIn,
  hasDocker,
  onlyThese,
  startContainer,
} from '../../test/docker.js';
import { git, newFolder, photograph, put, root, sample } from '../../test/helpers.js';
import { createAgent, scripted } from '../../test/planned.js';
import { spokeAs } from '../../test/running.js';
import { scriptedAdapter } from '../../test/scripted-agent/index.js';
import { give, waitFor } from '../../test/scripted-agent/play.js';
import { Run, type State } from '../agent-sessions/index.js';
import { bringBack, environment, removeCopy, watchOthers } from './index.js';
import { listening } from './listening.js';

interface Computer {
  name: string;
  env: NodeJS.ProcessEnv;
  stop: () => Promise<unknown> | undefined;
}

const pretended = (): Promise<Computer> => {
  const db = container('shop-db', Date.now());
  const { env, set } = dockerStandIn([db]);
  const stop = () => {
    set([{ ...db, state: 'exited', finished: Date.now() }]);
    return undefined;
  };
  return Promise.resolve({ name: db.name, env, stop });
};

const real = async (onTestFinished: TestContext['onTestFinished']): Promise<Computer> => {
  const wait = 'trap "exit 0" TERM; sleep 600 & wait';
  const { id, name } = await startContainer(onTestFinished, wait);
  return { name, env: onlyThese([id]), stop: () => docker('stop', id) };
};

describe('Damage to others is noticed', () => {
  it.for<[string, (finished: TestContext['onTestFinished']) => Promise<Computer>, boolean]>([
    ['a stand-in for Docker', pretended, true],
    ['the real Docker, where it is there', real, hasDocker],
  ])('The person stopped it: with %s', async ([, start, isHere], { onTestFinished, skip }) => {
    skip(!isHere, 'Docker or its small image is not here, so only the stand-in tests this.');
    const project = sample('three-changes');
    const copy = await copyOf(project);
    const computer = await start(onTestFinished);
    const { agent, script, received } = scripted(
      [
        { write: { 'login.txt': 'half\n' } },
        { use: 'Bash', about: 'docker compose down' },
        { waitFor: 'nothing' },
      ],
      [{ write: { 'login.txt': 'whole\n' } }, { end: { text: 'Done.' } }],
    );
    const states: State[] = [];
    const run = new Run({
      ...{ agent, folder: copy.record, onState: (state) => states.push(state) },
      beside: watchOthers({
        ...{ copy: copy.folder, env: computer.env, every: 1000, follow: 1000 },
        look: () => Promise.resolve({ all: [], isThere: () => true }),
      }),
    });
    const step = { purpose: 'build add-login', prompt: 'Build it.', folder: copy.workIn };
    const going = run.step(step);
    await spokeAs(script, 'agent 1');

    // The person edits, commits and changes the branch. The session does not notice it.
    put(join(project, 'mine.txt'), 'mine\n');
    git(project, 'add', '-A');
    git(project, 'commit', '--quiet', '-m', 'mine');
    git(project, 'checkout', '--quiet', '-b', 'idea');
    put(join(project, 'later.txt'), 'not committed\n');
    const before = photograph(project);
    while (run.lastUses.length === 0) await new Promise((resolve) => setTimeout(resolve, 20));
    await computer.stop();

    const result = await going;
    if (result.outcome !== 'paused') throw new Error(`The run did not pause: ${result.outcome}`);
    const { message, details = [] } = result.needsYou;
    expect(message).toMatch(
      new RegExp(
        `^The container "${computer.name}" stopped at \\d{4}-.* does not belong to this run\\.$`,
      ),
    );
    expect(details.at(-1)).toMatch(/Bash: docker compose down$/);
    expect(readFileSync(join(copy.record, 'sessions.txt'), 'utf8')).toContain(message);
    expect(photograph(project)).toEqual(before);
    expect(readFileSync(join(copy.workIn, 'login.txt'), 'utf8')).toBe('half\n');

    // It was the person, and the container stays as it is. One command goes on with the same session.
    expect(await run.step(step)).toMatchObject({ outcome: 'done', session: 1 });
    expect(received()[1]).toMatchObject({ sessionId: 'session-1', folder: copy.workIn });
    expect(states.at(-1)).toEqual({ is: 'resting' });
    git(copy.folder, 'add', '-A');
    git(copy.folder, 'commit', '--quiet', '-m', 'add-login: done');
    expect(await bringBack(copy)).toEqual({ isUpToDate: true });
    expect(git(project, 'show', `${copy.branch}:login.txt`)).toBe('whole\n');
    expect(branches(project).match(/^\S+/gm)).toEqual([copy.branch, 'idea', 'main']);
    expect(git(project, 'branch', '--show-current')).toBe('idea\n');
    expect(readFileSync(join(project, 'later.txt'), 'utf8')).toBe('not committed\n');
    expect(await removeCopy(project)).toMatchObject({ folder: copy.folder });
  });
});

it('pauses a real run when a program that listens has ended', async () => {
  // The session itself ends it, as it happened in our first build.
  const project = sample('three-changes');
  const copy = await copyOf(project);
  const { agent, script } = scripted([{ use: 'Bash', about: 'stop it' }, { waitFor: 'nothing' }]);
  const server = { program: { pid: 1, started: 1, name: 'server' }, ports: [4001], sockets: [] };
  let isThere = true;
  const run = new Run({
    ...{ agent, folder: copy.record },
    beside: watchOthers({
      ...{ copy: copy.folder, env: environment([], { PATH: '' }), every: 500, follow: 0 },
      look: () => Promise.resolve({ all: isThere ? [server] : [], isThere: () => isThere }),
    }),
  });
  const going = run.step({ purpose: 'build', prompt: 'Build it.', folder: copy.workIn });
  await waitFor(script, 'agent 1 runs');
  give(script, 'seen');
  isThere = false;
  const result = await going;
  expect(result).toMatchObject({ outcome: 'paused' });
  expect(JSON.stringify(result)).toContain('The program server (1) on port 4001 stopped between');
});

it('does not pause for a server that the session itself has started and ended', async () => {
  const play = pathToFileURL(join(root, 'test/scripted-agent/play.ts')).href;
  const script = newFolder('script');
  const program = join(script, 'agent.mjs');
  // An agent that starts a server. Both end when the test lets them.
  put(
    program,
    `import { spawn } from 'node:child_process';
import { give, waitFor } from ${JSON.stringify(play)};
const folder = ${JSON.stringify(script)};
const listen = "const s = require('node:net').createServer().listen(0, '127.0.0.1', () => console.log(s.address().port)); process.stdin.resume().on('end', () => process.exit());";
const server = spawn(process.execPath, ['-e', listen], { stdio: ['pipe', 'pipe', 'inherit'] });
server.stdout.on('data', (port) => give(folder, 'server', String(port).trim()));
console.log(JSON.stringify({ session: 'session-1' }));
await waitFor(folder, 'server may end');
server.stdin.end();
await waitFor(folder, 'agent may end');
console.log(JSON.stringify({ end: { text: 'Done.' } }));
process.exit();
`,
  );
  const adapter = scriptedAdapter(script);
  const agent = createAgent({
    ...adapter,
    open: (task, id) => {
      const opened = adapter.open(task, id);
      return { ...opened, command: { ...opened.command, args: [program] } };
    },
  });
  const copy = await copyOf(newProject());
  const looks: boolean[] = [];
  const run = new Run({
    ...{ agent, folder: copy.record },
    beside: watchOthers({
      ...{ copy: copy.folder, env: environment([], { PATH: '' }), every: 200 },
      // The real list, without the programs of others, which can end at any time.
      look: async () => {
        const now = await listening();
        const file = join(script, 'server.sign');
        const port = existsSync(file) ? Number(readFileSync(file, 'utf8')) : 0;
        const all = port ? now.all.filter(({ ports }) => ports.includes(port)) : [];
        looks.push(all.length > 0);
        // It was there for more than two looks, and then it was gone for two.
        if (looks.filter(Boolean).length > 3) give(script, 'server may end');
        if (looks.includes(true) && looks.slice(-2).every((one) => !one))
          give(script, 'agent may end');
        return { ...now, all };
      },
    }),
  });
  const step = { purpose: 'build', prompt: 'Build it.', folder: copy.workIn };
  expect(await run.step(step)).toMatchObject({ outcome: 'done' });
  expect(looks.filter(Boolean).length).toBeGreaterThan(3);
});
