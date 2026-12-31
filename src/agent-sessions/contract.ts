// What the program needs from any coding agent. Everything special about one agent stays in its adapter.
import type { Traces } from './programs.js';

/** What a session is told to do. */
export interface Task {
  prompt: string;
  /** The folder that the session works in. */
  folder: string;
  /** Shown in the agent's own list of sessions. */
  name?: string;
  /** The session is not meant to edit files. Commands could still change some, so look afterward. */
  readOnly?: boolean;
  /**
   * A JSON schema for an object. With it, the result has `data` of this form. Some agents fill in every
   * part, also one that is not required. So let a part be null when there can be nothing to say.
   */
  schema?: object;
  /** The most that this call may cost in dollars, if the agent can keep that itself. */
  budget?: number;
}

export type AgentEvent =
  /** The agent says something. */
  | { kind: 'text'; text: string }
  /** The agent uses a tool, such as a command. */
  | { kind: 'tool'; name: string; about: string }
  /**
   * The agent waits for its service by itself, for so many milliseconds if it says that. For this time,
   * being quiet is no bad sign.
   */
  | { kind: 'waiting'; reason: string; ms?: number }
  /** The agent works, and there is nothing to show. */
  | { kind: 'working' };

/** Why a session ended early. Only the adapter decides this. */
export type Failure =
  /** A usage limit, or a service that is busy or cannot be reached. It passes by itself. */
  | 'limit'
  /** Nothing is left to pay with. */
  | 'no money'
  /** The session cannot be continued: the agent does not know it, or its context is full. */
  | 'lost session'
  /** The service does not let this person in, such as when nobody is signed in. Trying again does not help. */
  | 'refused'
  | 'other';

interface Ended {
  /** What the agent said last. */
  text: string;
  /**
   * What the whole session cost so far in dollars, as the agent reports it, with everything before a
   * continue. Undefined when it ended without saying so.
   */
  cost: number | undefined;
  /** Programs that the agent had started and that went on after its end. They were stopped then. */
  left?: string[];
  /**
   * Why programs of the session can still be running. Then nothing may go on that could meet them.
   * Without this, everything has ended that the session had started.
   */
  unsure?: string;
}

export interface Done extends Ended {
  ok: true;
  /** The structured answer, when the task had a schema. */
  data: unknown;
}

export interface EndedEarly extends Ended {
  ok: false;
  failure: Failure;
  /** Why, in the words of the agent and not changed, so that a secret in it can still be found. */
  reason: string;
  /** What a person can do about it, when the agent has its own way. */
  next?: string;
  /** When a limit ends, in milliseconds since 1970, when the agent said so. */
  until?: number;
}

export type Result = Done | EndedEarly;

export interface Listener {
  onEvent?: (event: AgentEvent) => void;
  /** Every line that the agent prints, as it is. This is also its sign of life. */
  onLine?: (line: string, from: 'output' | 'errors') => void;
}

export interface Session {
  /** The agent's own name for the session, to continue it. Some agents tell it only after the start. */
  readonly id: string | undefined;
  readonly result: Promise<Result>;
  /** How the programs of the session can be found again when this program has ended. */
  readonly traces: Traces;
  /** Learns which programs belong to the session. Call it now and then, because later some cannot be found. */
  look: () => Promise<void>;
  /** Stops the session with everything it started, and nothing else. The result has this reason. */
  stop: (reason: string) => Promise<void>;
}

/** Who pays: the sign-in that the person made in the agent, or an API key in the terminal. */
export type Payer = 'sign-in' | 'key';

export interface Ready {
  name: string;
  version: string;
  /** One sentence that says who pays. */
  pays: string;
  /** What the tiny session cost, when the agent says that. */
  cost: number | undefined;
  /** What a run has to do without when it uses this agent, in one or two sentences each. */
  cannot: string[];
  /** What the maker of the agent says against this way of signing in, and where. The person decides. */
  advice?: { text: string; source: string };
}

export interface Agent {
  readonly name: string;
  /** Values that may never be shown or written down, by name. */
  readonly secrets: Readonly<Record<string, string>>;
  /** The version that is installed now. It rejects when nobody can tell. */
  version: (folder: string) => Promise<string>;
  /** Proves with one tiny session that the agent can do what a run needs. A `Problem` says what is missing. */
  check: (folder: string) => Promise<Ready>;
  start: (task: Task, listener?: Listener) => Session;
  continue: (sessionId: string, task: Task, listener?: Listener) => Session;
}
