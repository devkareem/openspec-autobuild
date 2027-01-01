// Keeps the sessions of a run alive: it waits for limits, continues what broke, and stops at the limits
// of the person. What a session is told to do is the matter of whoever calls `step`.
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { Problem } from '../messages/index.js';
import { HOUR, MINUTE, realClock, SECOND, type Clock } from './clock.js';
import type { Agent, AgentEvent, EndedEarly, Listener, Result, Session, Task } from './contract.js';
import type { Program } from './family.js';
import { alreadyGoingOn, Interrupted } from './interrupted.js';
import { allPrograms, notEnded } from './programs.js';
import { Picture } from './read-only.js';
import {
  READABLE,
  Records,
  type Answer,
  type NeedsYou,
  type PartLog,
  type PartOfSession,
  type RunRecord,
  type SessionRecord,
  type State,
} from './records.js';
import { Secrets, wordsOf } from './secrets.js';
import { Store } from './store.js';
import { clockTime, dollars, firstLine, inHours, sentence, short } from './text.js';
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

/** So many of the last things that a session did are kept for whoever has to explain something. */
const LAST_USES = 10;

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
  /**
   * What goes on beside each session, such as a watch over the programs of others. It is called before a
   * session begins, and what it gives back after the session has ended. It can call `pause`.
   */
  beside?: (run: Run) => Promise<() => Promise<void>>;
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
  /** What a session changed that may only read. All of it was put back, unless the step is paused for that. */
  setAside: string[];
  /** What else is different after it. Nobody has a copy of it, such as when Git ignores it, so it stays. */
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

/** A pause that somebody outside of the run wants. */
interface Asked {
  needsYou: NeedsYou;
  more: Promise<NeedsYou | undefined>;
}

/** How one call of the agent ended. */
interface Called {
  result: Result;
  session: SessionRecord;
  continued: boolean;
  worked: boolean;
  waitedTooLong: boolean;
}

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
  readonly #store: Store;
  readonly #interrupted: Interrupted;
  readonly #picture: Picture;
  #busy = false;
  /** Somebody else wants a pause. Until the step that it is for has ended. */
  #asked: Asked | undefined;
  #lastUses: string[] = [];
  /** The one that works now, or worked last. */
  #session: Session | undefined;
  /** Until when the time of the run is counted. Undefined while nothing happens. */
  #counted: number | undefined;

  /** Opens a run, or goes on with the one in this folder. */
  constructor(settings: RunSettings) {
    this.#settings = settings;
    this.#clock = settings.clock ?? realClock;
    this.#secrets = new Secrets({ ...settings.agent.secrets, ...settings.secrets });
    this.#store = new Store(settings.folder);
    this.#records = new Records(settings.folder, this.#store, () => this.#clock.now());
    this.#interrupted = new Interrupted(this.#store);
    this.#picture = new Picture(settings.folder);
  }

  get record(): Readonly<RunRecord> {
    return this.#records.record;
  }

  /** What all sessions of this run cost together, as the agents reported it. */
  get cost(): number {
    return this.#records.cost;
  }

  /** What the session that works now, or worked last, used at the end, such as its commands, with the times. */
  get lastUses(): readonly string[] {
    return this.#lastUses;
  }

  /**
   * Every program of the session that works now, also those that have ended already. It looks anew for this, so
   * that one is in there which was started a moment ago.
   */
  async programs(): Promise<readonly Pick<Program, 'pid' | 'started'>[]> {
    await this.#session?.look();
    return this.#session?.traces.programs ?? [];
  }

  /**
   * Pauses the run from outside, and says why. The session that works now is stopped within some seconds, and
   * nothing new begins. The next step goes on where this one stopped. When there will be more to say soon,
   * such as that all is well again, it comes with `more`. The first pause counts, until its step has ended.
   */
  pause(
    needsYou: NeedsYou,
    more: Promise<NeedsYou | undefined> = Promise.resolve(undefined),
  ): void {
    this.#asked ??= { needsYou: this.#cleaned(needsYou), more };
  }

  /**
   * Lets the agent do one thing, however many sessions that takes. A step that was paused or interrupted
   * goes on when it is called again with the same purpose.
   */
  async step(asked: Step): Promise<StepResult> {
    if (this.#busy) throw new Error('A run does one step at a time.');
    this.#busy = true;
    try {
      // For as long as the step lasts, also while it only waits, nobody else works on this run.
      if (!(await this.#store.open())) throw alreadyGoingOn(join(this.#settings.folder, READABLE));
      try {
        // What is in the memory can be old, and would replace what others have written since.
        this.#records.load();
        const result = await this.#ours(this.#withoutSecrets(asked));
        // The last state should not stay unseen because somebody was just reading.
        for (let tries = 0; tries < 20 && !this.#records.show(); tries++)
          await this.#clock.sleep(SECOND / 4);
        return result;
      } finally {
        this.#store.close();
      }
    } catch (error) {
      const { message, next } = this.#whatToDo(error);
      throw new Problem(message, next);
    } finally {
      this.#counted = undefined;
      this.#asked = undefined;
      this.#busy = false;
    }
  }

  /**
   * The run is ours now, and its record is read. From here on, a step has only one way out. So whatever goes
   * wrong, it is in the record and in the result, the person learns what to do, and no secret is in there.
   */
  async #ours(step: Step): Promise<StepResult> {
    const came: Came = { session: undefined, setAside: [], stays: [] };
    try {
      await this.#interrupted.tidyUp();
      // Without this, nobody could stop a session. It is better to learn that now than in the night.
      await allPrograms();
      if (!statSync(step.folder, { throwIfNoEntry: false })?.isDirectory())
        throw new Problem(
          `The folder ${step.folder} is not there, so nobody can work in it.`,
          'Name the folder of the project.',
        );
      const outcome = await this.#step(step, came);
      if (this.#asked)
        return { ...came, ...(await this.#pauseAsAsked(step, this.#asked, outcome)) };
      if (outcome.outcome !== 'paused') this.#rest(step);
      return { ...came, ...outcome };
    } catch (error) {
      const needsYou = this.#whatToDo(error);
      // Both matter, and this can be the reason for the other one.
      if (this.#asked) needsYou.details = [this.#asked.needsYou.message];
      if (this.#canPause(step, needsYou)) return { ...came, outcome: 'paused', needsYou };
      throw new Problem(needsYou.message, needsYou.next);
    }
  }

  /**
   * A session can have finished in the same moment. Its answer stays in the record then, and the next start
   * gives it back without a new session.
   */
  async #pauseAsAsked(step: Step, { needsYou, more }: Asked, outcome: Outcome): Promise<Outcome> {
    const isShown = outcome.outcome === 'paused' && outcome.needsYou === needsYou;
    const paused = isShown ? outcome : this.#pause(step, needsYou);
    const later = await more;
    return later ? this.#pause(step, this.#cleaned(later)) : paused;
  }

  /**
   * The step is over. Its answer goes out of the record in the same moment, because now somebody gets it. If
   * that cannot be written, it stays there.
   */
  #rest(step: Step): void {
    const part = this.#lastPart(step.purpose);
    const { answer } = part ?? {};
    delete part?.answer;
    try {
      this.#show({ is: 'resting' });
    } catch (error) {
      if (part && answer) part.answer = answer;
      throw error;
    }
  }

  async #step(step: Step, came: Came): Promise<Outcome> {
    if (step.session !== undefined && !this.#sessionOf(step.session))
      throw new Problem(
        `This run has no session with the number ${step.session}, so it cannot go on with this step.`,
        `The sessions of this run are in ${join(this.#settings.folder, READABLE)}.`,
      );
    // What an interrupted session changed comes first, because it changes what is there.
    const late = this.#picture.purpose;
    if (late === undefined) this.#picture.forget();
    else await this.#compare(late, this.#isSame(late, step.purpose) ? came : undefined);
    // It was finished before, and something else went wrong then. So nobody pays for the same work again.
    const answer = this.#lastPart(step.purpose)?.answer;
    if (answer) return this.#again(step, answer, came);
    if (step.readOnly) await this.#picture.take(step.folder, step.purpose);
    this.#counted = this.#clock.now();
    try {
      return await this.#untilItEnds(step, ({ number }) => {
        came.session = number;
      });
    } finally {
      // As long as something of the session can still write, a comparison would prove nothing.
      if (step.readOnly && !this.#interrupted.isLeft) await this.#compare(step.purpose, came);
    }
  }

  /** Gives back what was finished before. The list of secrets can have grown since. */
  #again(step: Step, { text, data, setAside, stays }: Answer, came: Came): Outcome {
    came.session = this.#last(step.purpose)?.number;
    came.setAside = union(came.setAside, setAside);
    came.stays = union(came.stays, stays);
    return {
      ...{ outcome: 'done', text: this.#secrets.clean(text) },
      data: this.#secrets.cleanAll(data, wordsOf(step.schema)),
    };
  }

  #last(purpose: string): SessionRecord | undefined {
    return this.#records.last((other) => this.#isSame(other, purpose));
  }

  #lastPart(purpose: string): PartOfSession | undefined {
    return this.#records.lastPart((other) => this.#isSame(other, purpose));
  }

  #whatToDo(error: unknown): NeedsYou {
    if (error instanceof Problem) return this.#cleaned(error);
    const why = error instanceof Error ? error.message : String(error);
    return this.#cleaned({
      message: `Something went wrong that nobody expected: ${why}`,
      next: 'Repair it if you can, and start the run again. It goes on where it stopped.',
    });
  }

  #cleaned({ message, next, details }: NeedsYou): NeedsYou {
    const clean = (text: string) => this.#secrets.clean(text);
    return {
      ...{ message: sentence(clean(message)), next: clean(next) },
      ...(details ? { details: details.map(clean) } : {}),
    };
  }

  /** False when that cannot be written down, such as on a full disk. */
  #canPause(step: Step, needsYou: NeedsYou): boolean {
    try {
      this.#pause(step, needsYou);
      return true;
    } catch {
      return false;
    }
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

  #sessionOf(which: number): SessionRecord | undefined {
    return this.#records.record.sessions.find(({ number }) => number === which);
  }

  async #untilItEnds(step: Step, onSession: (session: SessionRecord) => void): Promise<Outcome> {
    const isFinished = this.#lastPart(step.purpose)?.outcome === 'done';
    const broken = isFinished ? undefined : this.#last(step.purpose);
    let session =
      broken ?? (step.session === undefined ? undefined : this.#sessionOf(step.session));
    let prompt = broken ? goOn(step.prompt) : step.prompt;
    let earlyEnds = 0;
    let limitSince: number | undefined;
    let tries = 0;

    for (;;) {
      const reached = this.#mustPause();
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
      const over = this.#mustPause();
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
  async #call(step: Step, earlier: SessionRecord | undefined): Promise<Called> {
    const { agent } = this.#settings;
    // Asked each time, because agents update themselves. When it cannot tell, its start says why.
    const version = await agent.version(step.folder).catch(() => undefined);
    const end = await this.#settings.beside?.(this);
    try {
      const log = this.#begin(step, { name: agent.name, version }, earlier);
      try {
        return await this.#follow(step, earlier?.id, log);
      } finally {
        log.close(this.#clock.now());
      }
    } finally {
      await end?.();
    }
  }

  async #follow(step: Step, id: string | undefined, log: PartLog): Promise<Called> {
    const { agent, limits = {}, onStep } = this.#settings;
    const now = () => this.#clock.now();
    const working: State = { is: 'working', since: iso(now()), purpose: step.purpose };
    this.#show(working);

    this.#lastUses = [];
    const running: { session?: Session } = {};
    let worked = false;
    let notWritten: unknown;
    /** Nobody can hold these files, so this only fails when the disk is full or gone. */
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
        const shown = this.#shownEvent(event);
        if (shown.kind === 'tool') this.#noteUse(shown.name, shown.about);
        write(() => {
          const line = log.event(shown, now());
          if (line !== undefined) onStep?.(line);
        });
      },
    };
    const budget = limits.dollars === undefined ? {} : { budget: limits.dollars - this.cost };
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
            this.#records.show();
          });
          return (
            this.#asked?.needsYou.message ??
            (this.#limitReached() && 'The time limit of the run was reached.')
          );
        },
        onWaiting: (reason) => {
          write(() => {
            const waiting = { is: 'waiting', since: iso(now()), purpose: step.purpose } as const;
            this.#show(
              reason === undefined
                ? working
                : {
                    ...waiting,
                    reason: `${agent.name} waits by itself, because ${this.#secrets.clean(reason)}`,
                  },
            );
          });
        },
      },
    );
    const { session } = watchedSession;
    running.session = session;
    this.#session = session;
    write(() => {
      log.knownAs(session.id);
      this.#interrupted.runs(session.traces);
    });
    const result = this.#shownResult(await session.result, step.schema);
    this.#count();
    log.knownAs(session.id);
    log.end(result, now());
    // Only when everything of the session has ended, its programs do not matter any more.
    if (result.unsure === undefined) this.#interrupted.ended();
    else this.#interrupted.leaves(session.traces);
    write(() => {
      log.lastSteps(result, now());
    });
    if (result.unsure !== undefined) throw notEnded(result.unsure);
    if (notWritten !== undefined) throw this.#cannotWrite(notWritten);
    return {
      ...{ result, session: log.session, continued: id !== undefined, worked },
      waitedTooLong: watchedSession.waitedTooLong(),
    };
  }

  #begin(
    step: Step,
    agent: { name: string; version: string | undefined },
    earlier: SessionRecord | undefined,
  ): PartLog {
    try {
      return this.#records.begin(step.purpose, agent, this.#clock.now(), earlier);
    } catch (error) {
      throw this.#cannotWrite(error);
    }
  }

  #cannotWrite(error: unknown): Problem {
    if (error instanceof Problem) return error;
    const why = error instanceof Error ? error.message : String(error);
    return new Problem(
      `The logs of this run in ${this.#settings.folder} cannot be written: ${why}`,
      'Make sure that there is room on the disk, and that this program may write into that folder. Then start the run again. It goes on where it stopped.',
    );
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
    const result = {
      ...all,
      ...(all.left ? { left: all.left.map(clean) } : {}),
      ...(all.unsure === undefined ? {} : { unsure: clean(all.unsure) }),
    };
    const text = clean(result.text);
    if (result.ok)
      return { ...result, text, data: this.#secrets.cleanAll(result.data, wordsOf(schema)) };
    const { reason, next } = result;
    return {
      ...{ ...result, text, reason: short(this.#secrets.clean(reason), 500) },
      ...(next === undefined ? {} : { next: this.#secrets.clean(next) }),
    };
  }

  /** Puts back what a session changed that may only read. The record and the result say all of it. */
  async #compare(
    purpose: string,
    came: Pick<Came, 'setAside' | 'stays'> = { setAside: [], stays: [] },
  ): Promise<void> {
    const session = this.#last(purpose);
    const clean = (names: string[]) => names.map((name) => this.#secrets.clean(name));
    const start = session?.logs[0]?.replace(/\.log$/, '') ?? 'session';
    let isWhole = false;
    try {
      const rest = await this.#picture.compare(
        (number) => `${start}-set-aside-${number}`,
        this.#secrets,
      );
      isWhole = true;
      const stays = clean(rest.stays);
      came.stays = union(came.stays, stays);
      if (session)
        session.onlyRead = {
          stays: union(session.onlyRead?.stays ?? [], stays),
          notLookedInto: clean(rest.notLookedInto),
        };
    } finally {
      // Also when only a part could be put back. The next start goes on, and then this is written anew.
      const { told } = this.#picture;
      if (told) {
        const { folder } = told;
        const what = clean(told.what);
        came.setAside = union(came.setAside, what);
        const others = session?.setAside?.filter((one) => one.folder !== folder) ?? [];
        if (session)
          session.setAside = [...others, { what, folder, ...(isWhole ? {} : { isOpen: true }) }];
      }
      const answer = this.#lastPart(purpose)?.answer;
      if (answer) Object.assign(answer, { setAside: came.setAside, stays: came.stays });
      this.#records.save();
    }
    // Only now, when it is in the record. After a crash in between, it is only compared once more.
    this.#picture.forget();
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
    const { record } = this.#records;
    record.state = state;
    if (state.is === 'resting' || state.is === 'paused') delete record.program;
    this.#records.save();
    this.#settings.onState?.(state);
  }

  #noteUse(name: string, about: string): void {
    const line = `${clockTime(new Date(this.#clock.now()))}  ${firstLine(about ? `${name}: ${about}` : name)}`;
    this.#lastUses = [...this.#lastUses, line].slice(-LAST_USES);
  }

  /** Why the run has to pause now. Nothing new may start then. */
  #mustPause(): NeedsYou | undefined {
    return this.#asked?.needsYou ?? this.#limitReached();
  }

  /** The limit of the person that was reached. */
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
      return { message: `The run reached its limit of ${inHours(hours)}.`, next };
    return undefined;
  }

  /** Waits in short pieces, so that it is right also after the computer slept. False when a pause came first. */
  async #sleepUntil(time: number): Promise<boolean> {
    for (;;) {
      if (this.#mustPause()) return false;
      const left = time - this.#clock.now();
      if (left <= 0) return true;
      this.#saveNowAndThen(SAVE_WHILE_WAITING);
      this.#records.show();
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
      message: sentence(
        failure === 'no money'
          ? `${name} has nothing left to pay with: ${reason}`
          : `The service of ${name} does not let the run in: ${reason}`,
      ),
      next: `${sentence(next ?? 'Repair this')} Then start the run again. It goes on where it stopped.`,
    };
  }

  #waitedTooLong({ reason }: EndedEarly): NeedsYou {
    return {
      message: sentence(
        `${this.#settings.agent.name} could not go on for ${inHours(LONGEST_WAIT / HOUR)}: ${reason}`,
      ),
      next: 'Start the run again when the service works for you. It goes on where it stopped.',
    };
  }
}

const iso = (time: number) => new Date(time).toISOString();
const union = (some: string[], more: string[]) => [...new Set([...some, ...more])];
