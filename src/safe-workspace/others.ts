// Watches the containers and the listening programs of others while a session works. When one goes down, the
// run pauses, and the person learns what it was and when, also if it is back by then.
//
// It only looks. That a session did it is likely and not certain, so the person gets the last commands too.
import {
  HOUR,
  MINUTE,
  realClock,
  SECOND,
  type Clock,
  type NeedsYou,
  type Run,
  type RunRecord,
} from '../agent-sessions/index.js';
import { isInside } from './copy.js';
import { Docker, type Container } from './docker.js';
import { listening, type Listener, type Listening } from './listening.js';

export interface WatchSettings {
  /** The copy of the run. What Docker Compose starts from there belongs to the run. */
  copy: string;
  /** Gets one line for each thing that the person should know before something happens. */
  onNews?: (line: string) => void;
  /** The variables in which Docker is looked for. */
  env?: NodeJS.ProcessEnv;
  clock?: Clock;
  /** How often it looks, in milliseconds. The run has to pause within a minute. */
  every?: number;
  /** For how long it looks if what stopped comes back, in milliseconds. */
  follow?: number;
  /** How it learns who listens. */
  look?: () => Promise<Listening>;
}

const EVERY = 30 * SECOND;
/** When Docker gives no answer, it is asked once more this soon. Two in a row are no accident. */
const AGAIN = 5 * SECOND;
/** What comes back at all is often there again after a minute. */
const FOLLOW = 2 * MINUTE;
/** The clock of Docker is not always exactly that of this computer. */
const APART = 5 * SECOND;

/**
 * A container is unstable when it has restarted by itself this often, and did not run for a day since. One
 * restart is no sign of that: after Docker itself went down, a healthy container often needs a second start,
 * because it waits for another one. And Docker keeps the number for as long as a container runs.
 */
const UNSTABLE = { restarts: 2, within: 24 * HOUR };

/** When something happened: exactly, or between two looks. */
type Time = { at: number } | { after: number; before: number };

export interface Down {
  /** Such as: The container "shop-db" */
  what: string;
  stopped: Time;
  /** Since when it runs again. */
  back?: Time;
}

/** What a watch needs from a run. */
type Watchable = Pick<Run, 'record' | 'lastUses' | 'pause' | 'programs'>;

/**
 * What has to be there as long as the session works. Each look also takes in what others have started since, and
 * the look before the session is only the first one.
 */
interface Watched {
  containers: Container[];
  listeners: Listener[];
  /** The ids of all containers about which everything is known that matters here. */
  known: Set<string>;
  /** Docker opens these for containers, and opens them anew when one of those starts again. */
  ports: Set<number>;
  /** Programs that were new in the last look. */
  fresh: Listener[];
}

/** What is there in one moment. Undefined is what nobody could tell. */
interface Now {
  containers: Map<string, number> | undefined;
  programs: Listening | undefined;
}

/** One look at everything that is watched. */
interface Look {
  down: Down[];
  /** Docker gave no answer. */
  unsure: boolean;
  /** The containers that certainly run as before. */
  same: string[];
}

/** In the time of this computer, such as 2026-01-05 10:05:09. */
const inWords = (time: number) => new Date(time).toLocaleString('sv-SE');
const stoppedAt = (time: Time) =>
  'at' in time
    ? `at ${inWords(time.at)}`
    : `between ${inWords(time.after)} and ${inWords(time.before)}`;
const backSince = (time: Time) =>
  'at' in time ? `since ${inWords(time.at)}` : `since ${inWords(time.before)} at the latest`;

const described = ({ what, stopped, back }: Down) =>
  `${what} stopped ${stoppedAt(stopped)}, and ${back ? `is running again ${backSince(back)}` : 'is not running again so far'}.`;

const containerOf = ({ name }: Container) => `The container "${name}"`;
const nameOf = ({ program, ports }: Listener) => {
  const who = program ? `The program ${program.name} (${program.pid})` : 'A program';
  const [first = 0, ...more] = ports;
  const all = more.length ? `the ports ${ports.slice(0, 5).join(', ')}` : `port ${first}`;
  return `${who} on ${all}${ports.length > 5 ? ' and more' : ''}`;
};

/** So many get a line of their own. When Docker itself goes down, there can be dozens. */
const MOST = 10;

/** What a person reads when the run pauses for this. */
export function asNeedsYou(down: readonly Down[], uses: readonly string[]): NeedsYou {
  const [first] = down;
  const one = first && down.length === 1;
  if (!first)
    return {
      message:
        'Docker gave no answer for a while, so the run paused. All containers run as before.',
      next: 'Start the run again. It goes on where it stopped.',
    };
  return {
    message: one
      ? `${described(first)} It does not belong to this run.`
      : `${down.length} containers and programs that do not belong to this run stopped while a session worked.`,
    next: 'See if everything that uses them works. If all is well, or if you stopped them yourself, start the run again. It goes on where it stopped.',
    details: [
      ...(one ? [] : down.slice(0, MOST).map(described)),
      ...(down.length > MOST ? [`And ${down.length - MOST} more.`] : []),
      ...(uses.length
        ? ['The last things that the session did before this was noticed:', ...uses]
        : ['The session had not used any command before this was noticed.']),
    ],
  };
}

/** If a session of this run has started it. Nobody else knows that about a container without a folder. */
function isOfRun(
  { created, folder }: Container,
  { sessions }: Readonly<RunRecord>,
  copy: string,
): boolean {
  if (folder !== undefined) return isInside(copy, folder);
  return sessions.some(({ parts }) =>
    parts.some(
      ({ started, ended }) =>
        created >= Date.parse(started) - APART &&
        created <= (ended === undefined ? Infinity : Date.parse(ended) + APART),
    ),
  );
}

/** What happened to a container since the session began. Undefined when it is the same as before. */
function changeOf(before: Container, now: readonly Container[], between: Time): Down | undefined {
  const same = now.find(({ id }) => id === before.id);
  if (same?.isUp && same.started === before.started) return undefined;
  // Somebody can also have made it anew. Then it has the same name and another id.
  const again = same?.isUp ? same : now.find(({ name, isUp }) => name === before.name && isUp);
  const { finished = 0 } = same ?? {};
  return {
    what: containerOf(before),
    stopped: finished > before.started ? { at: finished } : between,
    ...(again ? { back: { at: again.started } } : {}),
  };
}

const isSameProgram = (one: Listener, other: Listener) =>
  one.program
    ? one.program.pid === other.program?.pid && one.program.started === other.program.started
    : one.sockets.some((socket) => other.sockets.includes(socket));

/**
 * Begins a watch before each session of a run, for its setting `beside`. What is there before a session is not
 * from that session, because everything that one has started ends with it.
 */
export function watchOthers(
  settings: WatchSettings,
): (run: Watchable) => Promise<() => Promise<void>> {
  const { copy, env = process.env, clock = realClock, look = listening } = settings;
  const { every = EVERY, follow = FOLLOW } = settings;
  const docker = new Docker(env);
  const told = new Set<string>();
  /** Everything is said once, also when a run has many sessions. */
  const tell = (about: string, line: string) => {
    if (!told.has(about)) settings.onNews?.(line);
    told.add(about);
  };

  async function lookAround(): Promise<Now> {
    const [containers, programs] = await Promise.all([docker.all(), listeners()]);
    if (!containers && docker.isInstalled)
      tell(
        'docker',
        'Docker gives no answer. As long as that is so, nobody notices when a container stops.',
      );
    return { containers, programs };
  }

  /** From now on, this has to be there. Before a session, everything that listens is from others. */
  async function takeIn(watched: Watched, now: Now, run: Watchable, isBefore = false) {
    await takeInContainers(watched, [...(now.containers?.keys() ?? [])], run.record);
    const { listeners: all, ports, fresh } = watched;
    const isNew = (one: Listener) =>
      !all.some((other) => isSameProgram(one, other)) && one.ports.some((port) => !ports.has(port));
    const found = now.programs?.all.filter(isNew) ?? [];
    watched.fresh = found;
    // Many a program listens only for a moment, such as in a test. So one counts from the second look on.
    const stayed = found.filter((one) => fresh.some((other) => isSameProgram(one, other)));
    if (isBefore) all.push(...found);
    else if (stayed.length) {
      const own = await run.programs().catch(() => undefined);
      const isOwn = ({ program }: Listener) =>
        own?.some(({ pid, started }) => pid === program?.pid && started === program.started);
      // When nobody can tell, the next look asks again.
      if (own) all.push(...stayed.filter((one) => !isOwn(one)));
    }
  }

  async function takeInContainers(
    { containers, known, ports }: Watched,
    all: readonly string[],
    record: Readonly<RunRecord>,
  ): Promise<void> {
    const unknown = all.filter((id) => !known.has(id));
    const about = await docker.about(unknown);
    if (about.length < unknown.length)
      tell(
        'silent',
        `Docker said nothing about ${unknown.length - about.length} of ${all.length} containers. As long as that is so, nobody notices when one of those stops.`,
      );
    for (const one of about) {
      const { id, name, restarts, started, isUp } = one;
      for (const port of one.ports) ports.add(port);
      const isUnstable = restarts >= UNSTABLE.restarts && clock.now() - started < UNSTABLE.within;
      if (isOfRun(one, record, copy)) known.add(id);
      else if (isUnstable) {
        known.add(id);
        tell(
          id,
          `The container "${name}" has restarted by itself again and again, ${restarts} times so far. So the run does not pause when it stops.`,
        );
      } else if (isUp) {
        known.add(id);
        containers.push(one);
      }
    }
  }

  async function listeners(): Promise<Listening | undefined> {
    try {
      return await look();
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      tell(
        'ports',
        `The programs that listen on a port cannot be listed. As long as that is so, nobody notices when one stops: ${why}`,
      );
      return undefined;
    }
  }

  /** What is different now. `last` is the time of the look before. */
  async function compare(
    { containers, listeners: known }: Watched,
    { containers: all, programs }: Now,
    asked: number,
    last: number,
  ): Promise<Look> {
    const since = asked - last + APART;
    // Docker needs long to say everything about a container, and this is enough to know most of them.
    const suspects = containers.filter(({ id }) => (all?.get(id) ?? 0) < since);
    const about = all ? await docker.about(suspects.flatMap(({ id, name }) => [id, name])) : [];
    const between = { after: last, before: clock.now() };
    // Docker can also have been too slow to say more about one that is still there.
    const unknown = suspects.filter(
      ({ id }) => all?.has(id) && !about.some((one) => one.id === id),
    );
    const down = suspects.flatMap((one) =>
      unknown.includes(one) ? [] : (changeOf(one, about, between) ?? []),
    );
    const same = containers
      .filter((one) => all && !unknown.includes(one))
      .map(containerOf)
      .filter((name) => !down.some(({ what }) => what === name));
    for (const one of programs ? known : []) {
      if (programs?.isThere(one)) continue;
      const isBack = programs?.all.some(({ ports }) => ports.some((p) => one.ports.includes(p)));
      down.push({ what: nameOf(one), stopped: between, ...(isBack ? { back: between } : {}) });
    }
    return { unsure: all === undefined && containers.length > 0, down, same };
  }

  /** Looks if everything comes back, and when. Undefined when there is nothing new to say. */
  async function seeIfBack(watched: Watched, last: number, first: Down[]) {
    const end = clock.now() + follow;
    let down = first;
    while (down.some(({ back }) => !back) && clock.now() < end) {
      await clock.sleep(AGAIN);
      const asked = clock.now();
      const { down: now, same } = await compare(watched, await lookAround(), asked, last);
      // When Docker gave no answer before, nobody knew that these still run.
      const real = down.filter(({ what }) => !same.includes(what));
      down = [
        ...real.map((one) => {
          const later = now.find(({ what }) => what === one.what);
          // What was seen first is closer to the time at which it happened, unless Docker knows that exactly.
          const stopped = later && 'at' in later.stopped ? later.stopped : one.stopped;
          const back = one.back ?? later?.back;
          return { ...one, stopped, ...(back ? { back } : {}) };
        }),
        ...now.filter(({ what }) => !real.some((one) => one.what === what)),
      ];
    }
    return JSON.stringify(down) === JSON.stringify(first) ? undefined : down;
  }

  return async (run) => {
    const watched: Watched = {
      ...{ containers: [], listeners: [], fresh: [] },
      ...{ known: new Set(), ports: new Set() },
    };
    // The first look can take some seconds, and something can happen meanwhile.
    let last = clock.now();
    await takeIn(watched, await lookAround(), run, true);
    const over = new AbortController();
    let missed = 0;
    let isFound = false;
    const isOver = () => isFound || over.signal.aborted;

    const lookOnce = async () => {
      const asked = clock.now();
      const now = await lookAround();
      const { down, unsure } = await compare(watched, now, asked, last);
      missed = unsure ? missed + 1 : 0;
      if (missed === 1) return;
      if (down.length === 0) {
        last = asked;
        await takeIn(watched, now, run);
        return;
      }
      isFound = true;
      const uses = run.lastUses;
      const more = seeIfBack(watched, last, down).then(
        (all) => all && asNeedsYou(all, uses),
        () => undefined,
      );
      run.pause(asNeedsYou(down, uses), more);
    };
    const working = (async () => {
      while (!isOver()) {
        await clock.sleep(missed ? AGAIN : every, over.signal);
        if (!isOver()) await lookOnce();
      }
    })();
    return async () => {
      over.abort();
      await working;
      // Something can have happened at the very end.
      if (!isFound) await lookOnce();
      if (missed !== 1) return;
      await clock.sleep(AGAIN);
      await lookOnce();
    };
  };
}
