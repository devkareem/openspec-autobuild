// Keeps the sessions of a run alive: it waits for limits, continues what broke, and stops at the limits
// of the person. What a session is told to do is the matter of whoever calls `step`.
import { statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { Problem } from '../messages/index.js';
import { HOUR, MINUTE, realClock, SECOND, type Clock } from './clock.js';
import type { Agent, AgentEvent, EndedEarly, Listener, Result, Session, Task } from './contract.js';
import { Interrupted } from './interrupted.js';
import { photograph, putBack, type Photograph } from './read-only.js';
import {
  Records,
  type NeedsYou,
  type RunRecord,
  type SessionRecord,
  type State,
} from './records.js';
import { Secrets, wordsOf } from './secrets.js';
import { dollars, sentence, short } from './text.js';
import { LONGEST_WAIT, watched } from './watch.js';

/** After this many early ends in a row, a step has failed. */
export const EARLY_ENDS = 4;
/** Before it continues after an early end. A short trouble, such as an update of the agent, passes then. */
const BEFORE_CONTINUE = [10 * SECOND, MINUTE, 5 * MINUTE];
/** Before it tries again after a limit, when the agent did not say when it ends. The last one repeats. */
const BEFORE_RETRY = [1, 2, 5, 10, 20, 30].map((minutes) => minutes * MINUTE);

/** How much of the time can be lost when the program ends. */
const SAVE_WHILE_WORKING = 30 * SECOND;
const SAVE_WHILE_WAITING = 10 * MINUTE;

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
  /** What else is different after it. Git ignores it or others work on it, so it stays as it is. */
  stays: string[];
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
  readonly #interrupted: Interrupted;
  #busy = false;
  /** Until when the time of the run is counted. Undefined while nothing happens. */
  #counted: number | undefined;

  /** Opens a run, or goes on with the one in this folder. */
  constructor(settings: RunSettings) {
    this.#settings = settings;
    this.#clock = settings.clock ?? realClock;
    this.#secrets = new Secrets({ ...settings.agent.secrets, ...settings.secrets });
    this.#records = new Records(settings.folder, () => this.#clock.now());
    this.#interrupted = new Interrupted(settings.folder);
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
  async step(asked: Step): Promise<StepResult> {
    if (this.#busy) throw new Error('A run does one step at a time.');
    this.#busy = true;
    try {
      if (!statSync(asked.folder, { throwIfNoEntry: false })?.isDirectory())
        throw new Problem(
          `The folder ${asked.folder} is not there, so nobody can work in it.`,
          'Name the folder of the project.',
        );
      // For as long as the step lasts, also while it only waits, nobody else works on this run.
      await this.#interrupted.claim();
      try {
        this.#records.goOn();
        return await this.#step(asked);
      } finally {
        this.#interrupted.release();
      }
    } finally {
      this.#counted = undefined;
      this.#busy = false;
    }
  }

  async #step(asked: Step): Promise<StepResult> {
    const step = this.#withoutSecrets(asked);
    const came: Came = { session: undefined, setAside: [], stays: [] };
    // What an interrupted session changed comes first, because it changes what is there.
    const late = this.#interrupted.picture();
    if (late) {
      const session = this.#records.last((purpose) => this.#isSame(purpose, late.purpose));
      const difference = await this.#compareLate(late.photo, session);
      if (this.#isSame(late.purpose, step.purpose)) Object.assign(came, difference);
    }
    const before = step.readOnly ? await this.#photograph(step) : undefined;
    this.#counted = this.#clock.now();
    let last: SessionRecord | undefined;
    let result: Outcome;
    try {
      result = await this.#untilItEnds(step, (session) => (last = session));
    } finally {
      if (before) {
        const { setAside, stays } = await this.#compare(before, last);
        came.setAside = [...new Set([...came.setAside, ...setAside])];
        came.stays = [...new Set([...came.stays, ...stays])];
      }
    }
    if (result.outcome !== 'paused') this.#show({ is: 'resting' });
    return { ...came, ...result, session: last?.number };
  }

  /** What the program itself says is cleaned here, and what the agent says in `#call`. Nowhere else. */
  #withoutSecrets(step: Step): Step {
    const clean = (text: string) => this.#secrets.clean(text);
    return {
      ...step,
      ...{ purpose: clean(step.purpose), prompt: clean(step.prompt) },
      ...(step.name === undefined ? {} : { name: clean(step.name) }),
    };
  }

  /** The list of secrets can have grown since a purpose was written down. */
  #isSame(purpose: string, other: string): boolean {
    return this.#secrets.clean(purpose) === this.#secrets.clean(other);
  }

  async #untilItEnds(step: Step, onSession: (session: SessionRecord) => void): Promise<Outcome> {
    const broken = this.#records.unfinished((purpose) => this.#isSame(purpose, step.purpose));
    let session =
      broken ?? this.#records.record.sessions.find(({ number }) => number === step.session);
    let prompt = broken ? goOn(step.prompt) : step.prompt;
    let earlyEnds = 0;
    let limitSince: number | undefined;
    let tries = 0;

    for (;;) {
      const reached = this.#limitReached();
      if (reached) return this.#pause(step, reached);

      const called = await this.#call({ ...step, prompt }, session);
      session = called.session;
      onSession(session);
      const { result } = called;
      if (result.ok) {
        const { text, data } = result;
        return { outcome: 'done', text, data };
      }
      // It can have been stopped for this, or have cost too much.
      const over = this.#limitReached();
      if (over) return this.#pause(step, over);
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
        prompt = takeOver(step.prompt);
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
        if (earlyEnds >= EARLY_ENDS) return { outcome: 'failed', reason: result.reason };
        await this.#sleepUntil(this.#clock.now() + (BEFORE_CONTINUE[earlyEnds - 1] ?? MINUTE));
      }
      // Without a name, nobody can continue it.
      if (session.id === undefined) session = undefined;
      prompt = session ? goOn(step.prompt) : takeOver(step.prompt);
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
          log.line(this.#secrets.cleanLine(line), from);
          log.knownAs(running.session?.id);
        });
      },
      onEvent: (event) => {
        if (event.kind !== 'waiting') worked = true;
        write(() => {
          const line = log.event(this.#shownEvent(event), now());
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
        onBeat: () => {
          // What only this program knows is written down, in case that it ends before the session.
          write(() => {
            this.#interrupted.runs(session.traces);
            this.#saveNowAndThen(SAVE_WHILE_WORKING);
          });
          return this.#limitReached() && 'The time limit of the run was reached.';
        },
        onWaiting: (reason) => {
          write(() => {
            const waiting = { is: 'waiting', since: iso(now()), purpose: step.purpose } as const;
            this.#show(
              reason === undefined
                ? working
                : {
                    ...waiting,
                    reason: `${agent.name} waits by itself, because ${this.#secrets.clean(reason)}.`,
                  },
            );
          });
        },
      },
    );
    const { session } = watchedSession;
    running.session = session;
    write(() => {
      log.knownAs(session.id);
      this.#interrupted.runs(session.traces);
    });
    const result = this.#shownResult(await session.result, step.schema);
    write(() => {
      // Everything of the session has ended, and the run still belongs to this program.
      this.#interrupted.runs();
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

  #shownEvent(event: AgentEvent): AgentEvent {
    const clean = (text: string) => this.#secrets.clean(text);
    switch (event.kind) {
      case 'text':
        return { ...event, text: clean(event.text) };
      case 'tool':
        return { ...event, name: clean(event.name), about: clean(event.about) };
      case 'waiting':
        return { ...event, reason: clean(event.reason) };
      case 'working':
        return event;
    }
  }

  #shownResult(all: Result, schema: object | undefined): Result {
    const clean = (text: string) => this.#secrets.clean(text);
    const result = all.left ? { ...all, left: all.left.map(clean) } : all;
    const text = clean(result.text);
    if (result.ok)
      return { ...result, text, data: this.#secrets.cleanAll(result.data, wordsOf(schema)) };
    const { reason, next } = result;
    return {
      ...{ ...result, text, reason: short(this.#secrets.clean(reason), 500) },
      ...(next === undefined ? {} : { next: this.#secrets.clean(next) }),
    };
  }

  /** Remembers the project before a session that may only read, also when this program ends. */
  async #photograph({ folder, purpose }: Step): Promise<Photograph> {
    const before = await photograph(folder);
    const way = relative(before.project, resolve(this.#settings.folder));
    if (!isAbsolute(way) && !way.startsWith('..'))
      throw new Problem(
        `The record of this run in ${this.#settings.folder} is inside of the project, where a session that may only read would seem to change it.`,
        'Choose a folder outside of the project for the run.',
      );
    this.#interrupted.keepPicture(purpose, before);
    return before;
  }

  /** The same for a session that was interrupted. Since then, the project can have been moved or removed. */
  async #compareLate(before: Photograph, session: SessionRecord | undefined) {
    const file = this.#interrupted.pictureFile;
    const without = `If you do not need this any more, delete ${file}, and start the run again.`;
    if (!statSync(before.project, { throwIfNoEntry: false })?.isDirectory())
      throw new Problem(
        `A session that may only read was interrupted, and its project ${before.project} is not there any more, so nobody can tell if it changed something.`,
        `Put the project back to this place. ${without}`,
      );
    try {
      return await this.#compare(before, session);
    } catch (error) {
      if (!(error instanceof Problem)) throw error;
      throw new Problem(error.message, `${error.next} ${without}`);
    }
  }

  /** Puts back what a session changed that may only read, and records it. */
  async #compare(
    before: Photograph,
    session: SessionRecord | undefined,
  ): Promise<Pick<Came, 'setAside' | 'stays'>> {
    const clean = (text: string) => this.#secrets.clean(text);
    const name = `${session?.log.replace(/\.log$/, '') ?? 'session'}-set-aside-${(session?.setAside?.length ?? 0) + 1}`;
    const difference = await putBack(before, join(this.#settings.folder, name), this.#secrets);
    const setAside = difference.putBack.map(clean);
    const stays = difference.stays.map(clean);
    if (session) {
      if (setAside.length) (session.setAside ??= []).push({ what: setAside, folder: name });
      session.onlyRead = {
        stays: [...new Set([...(session.onlyRead?.stays ?? []), ...stays])],
        notLookedInto: difference.notLookedInto.map(clean),
      };
      this.#records.save();
    }
    this.#interrupted.pictureIsCompared();
    return { setAside, stays };
  }

  /** Adds the time since the last count to the total of the run. */
  #count(): void {
    if (this.#counted === undefined) return;
    const now = this.#clock.now();
    this.#records.record.worked += Math.max(0, now - this.#counted);
    this.#counted = now;
  }

  #saveNowAndThen(pause: number): void {
    this.#count();
    if (this.#clock.now() - Date.parse(this.#records.record.saved) >= pause) this.#records.save();
  }

  #show(state: State): void {
    this.#count();
    this.#records.record.state = state;
    this.#records.save();
    this.#settings.onState?.(state);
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
      this.#saveNowAndThen(SAVE_WHILE_WAITING);
      await this.#clock.sleep(Math.min(left, MINUTE));
    }
  }

  #pause(step: Step, needsYou: NeedsYou): Outcome {
    this.#show({ is: 'paused', since: iso(this.#clock.now()), purpose: step.purpose, needsYou });
    return { outcome: 'paused', needsYou };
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
