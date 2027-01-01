import { describe, expect, it } from 'vitest';
import { soon, TestClock } from '../../test/clock.js';
import {
  container,
  docker,
  dockerStandIn,
  hasDocker,
  onlyThese,
  startContainer,
  type Pretended,
} from '../../test/docker.js';
import { newFolder } from '../../test/helpers.js';
import type { NeedsYou, RunRecord } from '../agent-sessions/index.js';
import { upFor } from './docker.js';
import { watchOthers, type WatchSettings } from './index.js';
import type { Listener, Listening } from './listening.js';

const SECOND = 1000;
const LOOK = 30 * SECOND;
/** The time at which the clock of a test begins. */
const START = Date.parse('2026-01-05T10:00:00.000Z');
const at = (seconds: number) => START + seconds * SECOND;
/** As the program writes it, in the time of this computer. */
const words = (seconds: number) => new Date(at(seconds)).toLocaleString('sv-SE');

const nobody = (): Promise<Listening> => Promise.resolve({ all: [], isThere: () => true });
const uses = ['10:00:10  Bash: docker compose down', '10:00:20  Read: src/a.ts'];

/** A run that notes each pause. */
function aRun(sessions: RunRecord['sessions'] = []) {
  const pauses: { needsYou: NeedsYou; more: Promise<NeedsYou | undefined> }[] = [];
  const record: RunRecord = {
    ...{ version: 1, state: { is: 'resting' }, saved: '', worked: 0, sessions },
  };
  const pause = (needsYou: NeedsYou, more = Promise.resolve<NeedsYou | undefined>(undefined)) => {
    pauses.push({ needsYou, more });
  };
  /** What the session itself has started. */
  const own: { pid: number; started: number }[] = [];
  const programs = () => Promise.resolve(own);
  return { record, lastUses: uses, pause, pauses, own, programs };
}

/** A watch beside a session, on a computer that the test controls. */
async function watch(
  containers: readonly Pretended[] | null,
  settings: Partial<WatchSettings> = {},
  run = aRun(),
  clock = new TestClock(),
) {
  const stand = dockerStandIn(containers);
  const news: string[] = [];
  /** Called for each wait after the session has been stopped. */
  const waits: (() => void)[] = [];
  let isWaiting = false;
  const hasFound = () => run.pauses.length > 0;
  const all: WatchSettings = {
    ...{ copy: newFolder('work'), env: stand.env, look: nobody },
    onNews: (line) => news.push(line),
    clock: {
      now: clock.now,
      sleep: async (ms, signal) => {
        isWaiting = signal !== undefined;
        await clock.sleep(ms, signal);
        isWaiting = false;
        if (!signal) for (const wait of waits) wait();
      },
    },
    ...settings,
  };
  const begin = watchOthers(all);
  const end = await begin(run);
  return {
    ...{ ...stand, run, pauses: run.pauses, news, clock, waits, end, begin },
    /** Lets time pass for one look after the other, and waits until each is over. */
    looks: async (count: number, pause = LOOK) => {
      for (let i = 0; i < count && !hasFound(); i++) {
        await clock.pass(pause);
        do await soon();
        while (!isWaiting && !hasFound());
      }
    },
  };
}

describe('Damage to others is noticed', () => {
  it('Containers of another project went down', async () => {
    // One restart before the run does not make a container unstable.
    const db = container('shop-db', START, { restarts: 1 });
    const web = container('shop-web', START);
    const settings = { follow: 15 * SECOND };
    const { set, looks, pauses, news, clock, end } = await watch([db, web], settings);
    await looks(2);
    expect(pauses).toEqual([]);
    set([{ ...db, state: 'exited', finished: at(72) }, web]);
    await clock.pass(LOOK);
    await end();
    expect(pauses).toHaveLength(1);
    const { needsYou } = pauses[0] ?? {};
    expect(needsYou?.message).toBe(
      `The container "shop-db" stopped at ${words(72)}, and is not running again so far. It does not belong to this run.`,
    );
    expect(needsYou?.details).toEqual([
      'The last things that the session did before this was noticed:',
      ...uses,
    ]);
    expect(needsYou?.next).toContain('start the run again');
    expect(news).toEqual([]);
    // It did not come back, so there is nothing more to say.
    expect(await pauses[0]?.more).toBeUndefined();
  });

  it('Back after a minute', async () => {
    const db = container('shop-db', START);
    const { set, clock, pauses, waits, end } = await watch([db]);
    const stopped: Pretended = { ...db, state: 'exited', finished: at(10) };
    set([stopped]);
    waits.push(() => {
      if (clock.now() >= at(70))
        set([{ ...stopped, state: 'running', status: 'Up 2 seconds', started: at(70) }]);
    });
    await clock.pass(LOOK);
    await end();
    // The pause does not wait for that.
    expect(pauses[0]?.needsYou.message).toContain('is not running again so far');
    expect((await pauses[0]?.more)?.message).toBe(
      `The container "shop-db" stopped at ${words(10)}, and is running again since ${words(70)}. It does not belong to this run.`,
    );
  });

  it('also when it is back before the next look, or was made anew', async () => {
    const [db, web] = [container('shop-db', START), container('shop-web', START)];
    const { set, looks, pauses } = await watch([db, web]);
    const anew = container('shop-web', START, { started: at(21), status: 'Up 9 seconds' });
    set([{ ...db, status: 'Up 10 seconds', finished: at(8), started: at(20) }, anew]);
    await looks(1);
    expect(pauses[0]?.needsYou.message).toMatch(/^2 containers and programs that do not belong/);
    expect(pauses[0]?.needsYou.details?.slice(0, 2)).toEqual([
      `The container "shop-db" stopped at ${words(8)}, and is running again since ${words(20)}.`,
      `The container "shop-web" stopped between ${words(0)} and ${words(30)}, and is running again since ${words(21)}.`,
    ]);
  });

  it('also when it was started again while the first look was still going on', async () => {
    const clock = new TestClock();
    const look = () => {
      // Docker needs so long when there are many containers.
      if (clock.now() === START) clock.jump(20 * SECOND);
      return nobody();
    };
    const db = container('shop-db', START);
    const { set, looks, pauses } = await watch([db], { look }, aRun(), clock);
    set([{ ...db, status: 'Up 45 seconds', finished: at(3), started: at(5) }]);
    await looks(1);
    expect(pauses[0]?.needsYou.message).toContain(`is running again since ${words(5)}`);
  });

  it('also when it was started while the session worked', async () => {
    const db = container('shop-db', START);
    const { set, looks, pauses } = await watch([db]);
    const folder = newFolder('another project');
    const young = { status: 'Up 10 seconds', created: at(40), started: at(41), folder };
    const web = container('shop-web', START, young);
    // This one was there before, and was not running when the session began.
    const queue = container('shop-queue', START, { status: 'Up 5 seconds', started: at(45) });
    await looks(1);
    set([db, web, queue]);
    await looks(2);
    expect(pauses).toEqual([]);
    set([db, { ...web, state: 'exited', finished: at(95) }]);
    await looks(1);
    expect(pauses[0]?.needsYou.details?.slice(0, 2)).toEqual([
      `The container "shop-web" stopped at ${words(95)}, and is not running again so far.`,
      `The container "shop-queue" stopped between ${words(90)} and ${words(120)}, and is not running again so far.`,
    ]);
  });

  it('also when Docker gave no answer before the session', async () => {
    const db = container('shop-db', START);
    const { set, looks, pauses, news } = await watch(null);
    set([db]);
    await looks(2);
    expect(pauses).toEqual([]);
    expect(news).toEqual([
      expect.stringMatching(/^Docker gives no answer\. As long as that is so/),
    ]);
    set([{ ...db, state: 'exited', finished: at(70) }]);
    await looks(1);
    expect(pauses[0]?.needsYou.message).toContain(`"shop-db" stopped at ${words(70)}`);
  });

  it('also one that needed some tries long ago and is healthy since', async () => {
    const day = 24 * 3600;
    const more = { restarts: 5, status: 'Up 4 days', started: at(-4 * day) };
    const app = container('shop-app', START, more);
    const { set, looks, pauses, news } = await watch([app]);
    expect(news).toEqual([]);
    set([{ ...app, state: 'exited', finished: at(10) }]);
    await looks(1);
    expect(pauses[0]?.needsYou.message).toContain('"shop-app"');
  });

  it('also one from a folder on a drive that is not there', async () => {
    const shop = container('shop-db', START, { folder: 'Q:\\shop' });
    const other = container('shop-web', START, { folder: '/not/there' });
    const { set, looks, pauses } = await watch([shop, other]);
    set([]);
    await looks(1);
    expect(pauses[0]?.needsYou.message).toMatch(/^2 containers/);
  });

  it('Unstable before the run', async () => {
    const queue = container('shop-queue', START, { restarts: 191, status: 'Up 3 seconds' });
    const db = container('shop-db', START);
    const { set, looks, pauses, news, end, begin, run } = await watch([queue, db]);
    const line =
      'The container "shop-queue" has restarted by itself again and again, 191 times so far. So the run does not pause when it stops.';
    expect(news).toEqual([line]);
    set([{ ...queue, restarts: 192, state: 'restarting', status: 'Restarting (1)' }, db]);
    await looks(1);
    set([db]);
    await looks(1);
    await end();
    // Another session of the run does not say it again, although it has restarted more often since.
    set([{ ...queue, restarts: 195 }, db]);
    await (
      await begin(run)
    )();
    expect(news).toEqual([line]);
    expect(pauses).toEqual([]);
  });

  it('and what belongs to the run may stop', async () => {
    const copy = newFolder('work');
    const part = {
      purpose: 'build',
      started: '2026-01-05T08:00:00Z',
      ended: '2026-01-05T09:00:00Z',
    };
    const sessions = [
      { number: 1, agent: 'A', cost: null, logs: [], steps: [], parts: [part] },
    ] satisfies RunRecord['sessions'];
    const during = Date.parse('2026-01-05T08:30:00Z');
    const own = [
      container('of-compose', START, { folder: `${copy}/app` }),
      container('of-a-session', START, { created: during }),
    ];
    // The person has started this one while a session worked. Docker Compose notes its folder.
    const other = container('shop-db', START, { created: during, folder: newFolder('shop') });
    const { set, looks, pauses, news } = await watch([...own, other], { copy }, aRun(sessions));
    set([other]);
    await looks(2);
    expect({ pauses, news }).toEqual({ pauses: [], news: [] });
    set([{ ...other, state: 'exited', finished: at(75) }]);
    await looks(1);
    expect(pauses[0]?.needsYou.message).toContain('"shop-db"');
  });

  it('also at the very end of a session', async () => {
    const db = container('shop-db', START);
    const { set, pauses, end } = await watch([db]);
    set([]);
    await end();
    expect(pauses).toHaveLength(1);
  });

  it('when Docker itself goes down, and not when it only misses one answer', async () => {
    const all = Array.from({ length: 12 }, (_, i) => container(`shop-${i + 1}`, START));
    const { set, clock, looks, pauses, waits, end } = await watch(all);
    set(null);
    await looks(1);
    set(all);
    // It is asked again after some seconds already.
    await looks(1, 5 * SECOND);
    await looks(1);
    expect(pauses).toEqual([]);

    set(null);
    await clock.pass(LOOK);
    await clock.pass(5 * SECOND);
    await end();
    const { needsYou, more } = pauses[0] ?? {};
    expect(needsYou?.message).toMatch(/^12 containers and programs that do not belong to this run/);
    expect(needsYou?.details?.[0]).toMatch(/^The container "shop-1" stopped between .* so far\.$/);
    expect(needsYou?.details?.[10]).toBe('And 2 more.');
    waits.push(() => {
      const started = at(130);
      set(all.map((one) => ({ ...one, status: 'Up 1 second', finished: at(80), started })));
    });
    expect((await more)?.details?.[0]).toBe(
      `The container "shop-1" stopped at ${words(80)}, and is running again since ${words(130)}.`,
    );
  });

  it('and a Docker that was only slow is not called a stop in the end', async () => {
    const all = [container('shop-db', START)];
    const { set, clock, pauses, waits, end } = await watch(all);
    set(null);
    await clock.pass(LOOK);
    await clock.pass(5 * SECOND);
    await end();
    waits.push(() => {
      set(all);
    });
    expect((await pauses[0]?.more)?.message).toMatch(
      /gave no answer .* All containers run as before/,
    );
  });

  it('on a computer without containers, and on one where Docker does not run', async () => {
    const without = await watch([], { env: { PATH: newFolder('no programs') } });
    await without.looks(1);
    const off = await watch(null);
    await off.looks(1);
    expect([...without.pauses, ...off.pauses, ...without.news]).toEqual([]);
    expect(off.news).toEqual([expect.stringMatching(/^Docker gives no answer\./)]);
  });

  it('with one quick question for each look, however many containers there are', async () => {
    const all = Array.from({ length: 20 }, (_, i) => container(`shop-${i + 1}`, START));
    const young = container('shop-young', START, { status: 'Up 10 seconds', started: at(-10) });
    const { asked, looks, pauses } = await watch([...all, young]);
    const before = asked().length;
    await looks(3);
    const ids = (line: string) => line.match(/[0-9a-f]{64}/g) ?? [];
    const later = asked().slice(before);
    expect(later.filter((line) => line.startsWith('ps'))).toHaveLength(3);
    for (const line of later) expect(ids(line).filter((id) => id !== young.id)).toEqual([]);
    expect(asked().every((line) => /^(ps|inspect) /.test(line))).toBe(true);
    expect(pauses).toEqual([]);
  });

  it('for programs that listen on a port too', async () => {
    const server = (pid: number, ports: number[]): Listener => ({
      ...{ program: { pid, started: 1, name: 'server' }, ports, sockets: [] },
    });
    let now = [server(11, [4001]), server(12, [4002, 4003]), server(13, [4010])];
    const look = () =>
      Promise.resolve({
        all: now,
        isThere: ({ program }: Listener) => now.some((one) => one.program?.pid === program?.pid),
      });
    // Docker opens this port for the container, and opens it anew when that one restarts by itself.
    const queue = container('shop-queue', START, { restarts: 3, port: 4010 });
    const { looks, pauses, waits } = await watch([queue], { look });
    now = now.slice(0, 2);
    await looks(1);
    expect(pauses).toEqual([]);
    now = [server(11, [4001]), server(22, [4003])];
    await looks(1);
    expect(pauses[0]?.needsYou.message).toBe(
      `The program server (12) on the ports 4002, 4003 stopped between ${words(30)} and ${words(60)}, and is running again since ${words(60)} at the latest. It does not belong to this run.`,
    );
    expect(waits).toEqual([]);
  });

  it('also for a program that began to listen while the session worked', async () => {
    const server = (pid: number, ports: number[]): Listener => ({
      ...{ program: { pid, started: pid, name: 'server' }, ports, sockets: [] },
    });
    let now = [server(11, [4001])];
    const look = () =>
      Promise.resolve({
        all: now,
        isThere: ({ program }: Listener) => now.some((one) => one.program?.pid === program?.pid),
      });
    const run = aRun();
    const { set, looks, pauses } = await watch([], { look }, run);
    // One of the person, one of the session, one that is only there for a moment, and the port of a container.
    run.own.push({ pid: 13, started: 13 });
    now = [server(11, [4001]), server(12, [4002]), server(13, [4003]), server(14, [4004])];
    now.push(server(15, [4005]));
    set([container('shop-db', START, { folder: newFolder('shop'), port: 4005 })]);
    await looks(1);
    now = now.filter(({ program }) => program?.pid !== 14);
    await looks(1);
    now = [server(11, [4001]), server(12, [4002])];
    await looks(1);
    expect(pauses).toEqual([]);
    now = [server(11, [4001])];
    await looks(1);
    expect(pauses[0]?.needsYou.message).toMatch(/^The program server \(12\) on port 4002 stopped/);
  });

  it('and says so when Docker does not tell everything', async () => {
    // Docker shows it, and has nothing to say about it.
    const odd = container('shop-odd', START, { id: 'f'.repeat(64) });
    const { news, pauses, looks } = await watch([odd, container('shop-db', START)]);
    await looks(1);
    expect(news).toEqual([expect.stringMatching(/^Docker said nothing about 1 of 2 containers/)]);
    expect(pauses).toEqual([]);
  });

  it('and says so when nobody can tell who listens', async () => {
    const look = () => Promise.reject(new Error('It is not allowed.'));
    const { looks, pauses, news } = await watch([container('shop-db', START)], { look });
    await looks(2);
    expect(pauses).toEqual([]);
    expect(news).toEqual([expect.stringMatching(/cannot be listed.*: It is not allowed\.$/)]);
  });
});

it.each([
  ['Up 3 hours (healthy)', 2.5 * 3600],
  ['Up About an hour', 1800],
  ['Up About a minute', 30],
  ['Up 7 seconds (health: starting)', 6.5],
  ['Up Less than a second', 0],
  ['Up 2 weeks', 1.5 * 7 * 86_400],
  ['Up 2 hours (Paused)', 0],
  ['Restarting (1) 5 seconds ago', 0],
  ['something new', 0],
])('knows for how long a container runs at least: %s', (status, seconds) => {
  expect(upFor(status)).toBe(seconds * SECOND);
});

/**
 * Fails when the test has made the file for this start, and then Docker starts it again by itself. So it restarts
 * exactly as often as the test wants, however slow the computer is. Nobody makes a file for it any more when the
 * test was broken off, and then it ends by itself.
 */
const RESTARTS = `n=$(cat /starts 2>/dev/null || echo 0); echo $((n + 1)) > /starts
for i in $(seq 600); do [ -e /end-$n ] && exit 1; sleep 1; done`;

describe('With real containers, which only this test has started', () => {
  const real = async (ids: string[]) => {
    const run = aRun();
    const news: string[] = [];
    const end = await watchOthers({
      ...{ copy: newFolder('work'), env: onlyThese(ids), look: nobody },
      // It ends as soon as everything is back, so a slow computer can take its time.
      ...{ every: SECOND, follow: 3600 * SECOND, onNews: (line) => news.push(line) },
    })(run);
    return { ...run, news, end };
  };
  const until = async (happened: () => boolean | Promise<boolean>) => {
    while (!(await happened())) await new Promise((resolve) => setTimeout(resolve, 200));
  };

  it('one stops, one is back after ten seconds, and one restarts all the time', async ({
    onTestFinished,
    skip,
  }) => {
    skip(!hasDocker, 'Docker or its small image is not here, so only the stand-in tests this.');
    const started = (...args: [string, ...string[]]) => startContainer(onTestFinished, ...args);
    const wait = 'trap "exit 0" TERM; sleep 600 & wait';
    const [db, web, queue] = await Promise.all([
      started(wait),
      started(wait),
      started(RESTARTS, '--restart', 'on-failure:5'),
    ]);
    const hasRestarted = async (times: number) => {
      const format = '{{.State.Status}} {{.RestartCount}}';
      return (await docker('inspect', '--format', format, queue.id)) === `running ${times}`;
    };
    await docker('exec', queue.id, 'touch', '/end-0', '/end-1');
    await until(() => hasRestarted(2));
    const [one, other] = await Promise.all([real([db.id, queue.id]), real([web.id, queue.id])]);
    const unstable = new RegExp(
      `^The container "${queue.name}" has restarted by itself again and again`,
    );
    for (const { news } of [one, other]) expect(news).toEqual([expect.stringMatching(unstable)]);
    await docker('exec', queue.id, 'touch', '/end-2');
    await until(() => hasRestarted(3));
    expect([...one.pauses, ...other.pauses]).toEqual([]);

    await Promise.all([docker('stop', db.id), docker('stop', web.id)]);
    await until(() => one.pauses.length > 0 && other.pauses.length > 0);
    await new Promise((resolve) => setTimeout(resolve, 10 * SECOND));
    await Promise.all([docker('start', web.id), docker('start', db.id), one.end(), other.end()]);
    for (const [name, { pauses }] of [[db.name, one] as const, [web.name, other] as const]) {
      const time = String.raw`\d{4}-\d\d-\d\d \d\d:\d\d:\d\d`;
      const start = `^The container "${name}" stopped at (${time}), and is`;
      expect(pauses).toHaveLength(1);
      expect(pauses[0]?.needsYou.message).toMatch(new RegExp(`${start} not running again so far`));
      const later = (await pauses[0]?.more)?.message ?? '';
      const [, stopped = '', back = ''] =
        new RegExp(`${start} running again since (${time})\\.`).exec(later) ?? [];
      expect(Date.parse(back) - Date.parse(stopped), later).toBeGreaterThanOrEqual(9 * SECOND);
    }
  });
});
