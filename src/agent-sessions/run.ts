// Keeps the sessions of a run alive: it waits for limits, continues what broke, and stops at the limits
// of the person. What a session is told to do is the matter of whoever calls `step`.
import { isAbsolute, join, relative, resolve } from 'node:path';
import { Problem } from '../messages/index.js';
import { HOUR, MINUTE, realClock, SECOND, type Clock } from './clock.js';
import type { Agent, EndedEarly, Listener, Result, Session, Task } from './contract.js';
import { photograph, putBack } from './read-only.js';
import {
  Records,
  type NeedsYou,
  type RunRecord,
  type SessionRecord,
  type State,
} from './records.js';
import { Secrets } from './secrets.js';
import { dollars, sentence } from './text.js';
import { LONGEST_WAIT, watched } from './watch.js';

/** After this many early ends in a row, a step has failed. */
export const EARLY_ENDS = 4;
/** Before it continues after an early end. A short trouble, such as an update of the agent, passes then. */
const BEFORE_CONTINUE = [10 * SECOND, MINUTE, 5 * MINUTE];
/** Before it tries again after a limit, when the agent did not say when it ends. The last one repeats. */
const BEFORE_RETRY = [1, 2, 5, 10, 20, 30].map((minutes) => minutes * MINUTE);

/** What the person allows. Without a number there is no limit. */
export interface Limits {
  /** How long the run may work and wait in total. */
  hours?: number;
  /** How much the agents may report as their cost in total. */
  dollars?: number;
  /** How long a session may show no sign of life. */
  silentMinutes?: number;
}

export interface RunSettings {
  agent: Agent;
  /** Where the record and the logs of this run are. It must be outside of the project. */
  folder: string;
  limits?: Limits;
  /** Values that may not be shown or written down, by name. */
  secrets?: Readonly<Record<string, string>>;
  clock?: Clock;
  onState?: (state: State) => void;
  /** One readable line for each step of a session. */
  onStep?: (line: string) => void;
}

export interface Step extends Omit<Task, 'budget'> {
  /** What this is for, such as "build add-greeting". The same purpose goes on where it stopped. */
  purpose: string;
  /** The number of an earlier session that should do this too, because it knows the work. */
  session?: number;
}

interface Came {
  /** The number of the last session of this step in the record. */
  session: number | undefined;
  /** What a session changed that may only read. All of it was put back. */
  setAside: string[];
}

export type StepResult = Came &
  (
    | { outcome: 'done'; text: string; data: unknown }
    | { outcome: 'failed'; reason: string }
    | { outcome: 'paused'; needsYou: NeedsYou }
  );

type Outcome =
  | { outcome: 'done'; text: string; data: unknown }
  | { outcome: 'failed'; reason: string }
  | { outcome: 'paused'; needsYou: NeedsYou };

const LOOK_FIRST =
  'Look at the state of the work first, keep what is good, and go on until all of it is done.';
const goOn = (prompt: string) =>
  `Your work on this task was interrupted before it was finished. ${LOOK_FIRST} This is the task again:\n\n${prompt}`;
const takeOver = (prompt: string) =>
  `${prompt}\n\nAnother session has already begun this work and cannot go on. ${LOOK_FIRST}`;

export class Run {
  readonly #settings: RunSettings;
  readonly #clock: Clock;
  readonly #secrets: Secrets;
  readonly #records: Records;
  #busy = false;
  /** Until when the time of the run is counted. Undefined while nothing happens. */
  #counted: number | undefined;

  /** Opens a run, or goes on with the one in this folder. */
  constructor(settings: RunSettings) {
    this.#settings = settings;
    this.#clock = settings.clock ?? realClock;
    this.#secrets = new Secrets({ ...settings.agent.secrets, ...settings.secrets });
    this.#records = new Records(settings.folder, this.#secrets);
  }

  get record(): Readonly<RunRecord> {
    return this.#records.record;
  }

  /** What all sessions of this run cost together, as the agents reported it. */
  get cost(): number {
    return this.#records.cost;
  }

  /**
   * Lets the agent do one thing, however many sessions that takes. A step that was paused or interrupted
   * goes on when it is called again with the same purpose.
   */
  async step(step: Step): Promise<StepResult> {
    if (this.#busy) throw new Error('A run does one step at a time.');
    this.#busy = true;
    try {
      const before = step.readOnly ? await this.#photograph(step.folder) : undefined;
      this.#counted = this.#clock.now();
      const setAside: string[] = [];
      let last: SessionRecord | undefined;
      let result: Outcome;
      try {
        result = await this.#untilItEnds(step, (session) => (last = session));
      } finally {
        if (before) setAside.push(...(await this.#putBack(before, last)));
      }
      if (result.outcome !== 'paused') this.#show({ is: 'resting' });
      return { ...result, session: last?.number, setAside };
    } finally {
      this.#counted = undefined;
      this.#busy = false;
    }
  }

  async #untilItEnds(step: Step, onSession: (session: SessionRecord) => void): Promise<Outcome> {
    const task = { ...step, prompt: this.#secrets.clean(step.prompt) };
    const broken = this.#records.unfinished(step.purpose);
    let session =
      broken ?? this.#records.record.sessions.find(({ number }) => number === step.session);
    let prompt = broken ? goOn(task.prompt) : task.prompt;
    let earlyEnds = 0;
    let limitSince: number | undefined;
    let tries = 0;

    for (;;) {
      const reached = this.#limitReached();
      if (reached) return this.#pause(step, reached);

      const called = await this.#call({ ...task, prompt }, session);
      session = called.session;
      onSession(session);
      const { result } = called;
      if (result.ok) {
        const { text, data } = result;
        return {
          outcome: 'done',
          text: this.#secrets.clean(text),
          data: this.#secrets.cleanAll(data),
        };
      }
      if (called.worked) {
        // It got through in the meantime, so a limit now is a new one.
        limitSince = undefined;
        tries = 0;
      }
      if (result.failure === 'no money' || result.failure === 'refused')
        return this.#pause(step, this.#blocked(result));
      if (called.waitedTooLong) return this.#pause(step, this.#waitedTooLong(result));

      if (result.failure === 'lost session' && called.continued) {
        session = undefined;
        prompt = takeOver(task.prompt);
        continue;
      }
      if (result.failure === 'limit') {
        const now = this.#clock.now();
        limitSince ??= now;
        const end = limitSince + LONGEST_WAIT;
        if (now >= end) return this.#pause(step, this.#waitedTooLong(result));
        const { until = 0 } = result;
        const pause = BEFORE_RETRY[Math.min(tries++, BEFORE_RETRY.length - 1)] ?? MINUTE;
        const next = Math.min(until > now ? until + MINUTE : now + pause, end);
        this.#show({
          ...{ is: 'waiting', since: iso(limitSince), purpose: step.purpose, until: iso(next) },
          reason: `${this.#settings.agent.name} cannot go on now: ${result.reason}`,
        });
        if (!(await this.#sleepUntil(next))) continue;
      } else {
        earlyEnds++;
        if (earlyEnds >= EARLY_ENDS)
          return { outcome: 'failed', reason: this.#secrets.clean(result.reason) };
        await this.#sleepUntil(this.#clock.now() + (BEFORE_CONTINUE[earlyEnds - 1] ?? MINUTE));
      }
      // Without a name, nobody can continue it.
      if (session.id === undefined) session = undefined;
      prompt = session ? goOn(task.prompt) : takeOver(task.prompt);
    }
  }

  /** Starts a session or continues one, and follows it to its end. */
  async #call(
    step: Step,
    earlier: SessionRecord | undefined,
  ): Promise<{
    result: Result;
    session: SessionRecord;
    continued: boolean;
    worked: boolean;
    waitedTooLong: boolean;
  }> {
    const { agent, limits = {}, onStep } = this.#settings;
    const now = () => this.#clock.now();
    const working: State = { is: 'working', since: iso(now()), purpose: step.purpose };
    const log = this.#records.begin(step.purpose, agent.name, now(), earlier);
    this.#show(working);

    const running: { session?: Session } = {};
    let worked = false;
    let notWritten: unknown;
    /** A full disk must not end the program in the middle of a session. */
    const write = (work: () => void) => {
      if (notWritten !== undefined) return;
      try {
        work();
      } catch (error) {
        notWritten = error;
        void running.session?.stop('Its log could not be written.');
      }
    };
    const listener: Listener = {
      onLine: (line, from) => {
        write(() => {
          log.line(line, from);
          log.knownAs(running.session?.id);
        });
      },
      onEvent: (event) => {
        if (event.kind !== 'waiting') worked = true;
        write(() => {
          const line = log.event(event, now());
          if (line !== undefined) onStep?.(line);
        });
      },
    };
    const budget = limits.dollars === undefined ? {} : { budget: limits.dollars - this.cost };
    const { id } = earlier ?? {};
    const watchedSession = watched(
      (all) => {
        const task: Task = { ...step, ...budget };
        return id === undefined ? agent.start(task, all) : agent.continue(id, task, all);
      },
      listener,
      {
        clock: this.#clock,
        ...(limits.silentMinutes === undefined ? {} : { silent: limits.silentMinutes * MINUTE }),
        onWaiting: (reason) => {
          write(() => {
            const waiting = { is: 'waiting', since: iso(now()), purpose: step.purpose } as const;
            this.#show(
              reason === undefined
                ? working
                : { ...waiting, reason: `${agent.name} waits by itself, because ${reason}.` },
            );
          });
        },
      },
    );
    const { session } = watchedSession;
    running.session = session;
    log.knownAs(session.id);
    const result = await session.result;
    write(() => {
      this.#count();
      log.knownAs(session.id);
      log.end(result, now());
    });
    if (notWritten !== undefined)
      throw new Problem(
        `The record of this run in ${this.#settings.folder} cannot be written: ${notWritten instanceof Error ? notWritten.message : 'unknown error'}`,
        'Make sure that there is room on the disk, and start the run again. It goes on where it stopped.',
      );
    return {
      ...{ result, session: log.session, continued: id !== undefined, worked },
      waitedTooLong: watchedSession.waitedTooLong(),
    };
  }

  async #photograph(folder: string): ReturnType<typeof photograph> {
    const before = await photograph(folder);
    const way = relative(before.project, resolve(this.#settings.folder));
    if (!isAbsolute(way) && !way.startsWith('..'))
      throw new Problem(
        `The record of this run in ${this.#settings.folder} is inside of the project, where a session that may only read would seem to change it.`,
        'Choose a folder outside of the project for the run.',
      );
    return before;
  }

  async #putBack(
    before: Awaited<ReturnType<typeof photograph>>,
    session: SessionRecord | undefined,
  ): Promise<string[]> {
    const name = `${session?.log.replace(/\.log$/, '') ?? 'session'}-set-aside-${(session?.setAside?.length ?? 0) + 1}`;
    const what = await putBack(before, join(this.#settings.folder, name), (text) =>
      this.#secrets.clean(text),
    );
    if (what.length === 0) return what;
    if (session) (session.setAside ??= []).push({ what, folder: name });
    this.#records.save();
    return what;
  }

  /** Adds the time since the last count to the total of the run. */
  #count(): void {
    if (this.#counted === undefined) return;
    const now = this.#clock.now();
    this.#records.record.worked += Math.max(0, now - this.#counted);
    this.#counted = now;
  }

  #show(state: State): void {
    this.#count();
    this.#records.record.state = state;
    this.#records.save();
    this.#settings.onState?.(this.#secrets.cleanAll(state) as State);
  }

  /** The limit of the person that was reached. Nothing new may start then. */
  #limitReached(): NeedsYou | undefined {
    this.#count();
    const { hours, dollars: most } = this.#settings.limits ?? {};
    const next = 'Set a higher limit and start the run again. It goes on where it stopped.';
    if (most !== undefined && this.cost >= most)
      return {
        message: `The run reached its limit of ${dollars(most)}. The agents reported ${dollars(this.cost)} so far, which is their own estimate and not a bill.`,
        next,
      };
    if (hours !== undefined && this.#records.record.worked >= hours * HOUR)
      return { message: `The run reached its limit of ${hours} hours.`, next };
    return undefined;
  }

  /** Waits in short pieces, so that it is right also after the computer slept. False when a limit came first. */
  async #sleepUntil(time: number): Promise<boolean> {
    for (;;) {
      if (this.#limitReached()) return false;
      const left = time - this.#clock.now();
      if (left <= 0) return true;
      await this.#clock.sleep(Math.min(left, MINUTE));
    }
  }

  #pause(step: Step, needsYou: NeedsYou): Outcome {
    this.#show({ is: 'paused', since: iso(this.#clock.now()), purpose: step.purpose, needsYou });
    return { outcome: 'paused', needsYou: this.#secrets.cleanAll(needsYou) as NeedsYou };
  }

  #blocked({ failure, reason, next }: EndedEarly): NeedsYou {
    const { name } = this.#settings.agent;
    return {
      message:
        failure === 'no money'
          ? `${name} has nothing left to pay with: ${reason}`
          : `The service of ${name} does not let the run in: ${reason}`,
      next: `${sentence(next ?? 'Repair this')} Then start the run again. It goes on where it stopped.`,
    };
  }

  #waitedTooLong({ reason }: EndedEarly): NeedsYou {
    return {
      message: `${this.#settings.agent.name} could not go on for ${LONGEST_WAIT / HOUR} hours: ${reason}`,
      next: 'Start the run again when the service works for you. It goes on where it stopped.',
    };
  }
}

const iso = (time: number) => new Date(time).toISOString();
