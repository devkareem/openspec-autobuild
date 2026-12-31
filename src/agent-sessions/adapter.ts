import { randomUUID } from 'node:crypto';
import { asProblem, Problem } from '../messages/index.js';
import type {
  Agent,
  AgentEvent,
  EndedEarly,
  Listener,
  Ready,
  Result,
  Session,
  Task,
} from './contract.js';
import { startProgram, type Command, type Ending } from './program.js';
import { Secrets } from './secrets.js';
import { secretsIn, withoutOuterSession } from './terminal.js';

/** Reads the output of one call of an agent. */
export interface Reader {
  /** The agent's own name for the session, as soon as it is known. */
  readonly id: string | undefined;
  read: (line: string) => AgentEvent[];
  /** What came out, for an agent that ended by itself. */
  result: (ending: Ending) => Result;
}

/** One call of an agent, before its start. */
export interface Opened {
  command: Command;
  reader: Reader;
  /** Removes what was only made for this call, such as a file for an option. Called after its end. */
  tidyUp?: () => void;
}

/** Everything that is special about one agent. The rest is the same for all. docs/add-a-builder.md explains it. */
export interface Adapter {
  readonly name: string;
  /** The variables of the terminal. What is secret in them, and what no session gets, is the same for all. */
  readonly env: NodeJS.ProcessEnv;
  version: (folder: string) => Promise<string>;
  check: (folder: string) => Promise<Ready>;
  /** How to start a session, or to continue the one with this id. A `Problem` says why it cannot be now. */
  open: (task: Task, sessionId: string | undefined) => Opened;
}

/** The agent cannot be started now. For a run, this is an early end like any other. */
const endedAtOnce = (id: string | undefined, { message, next }: Problem): Session => ({
  id,
  traces: { system: '', mark: '', programs: [] },
  result: Promise.resolve({
    ...{ ok: false, failure: 'other', reason: message, next, text: '', cost: undefined },
  }),
  look: () => Promise.resolve(),
  stop: () => Promise.resolve(),
});

export function startSession(
  adapter: Pick<Adapter, 'open'>,
  task: Task,
  sessionId: string | undefined,
  { onEvent, onLine }: Listener = {},
): Session {
  let opened: Opened;
  try {
    opened = adapter.open(task, sessionId);
  } catch (error) {
    if (!(error instanceof Problem)) throw error;
    return endedAtOnce(sessionId, error);
  }
  const { command, reader, tidyUp } = opened;
  const env = withoutOuterSession(command.env);
  const program = startProgram({ ...command, env }, randomUUID(), (line, from) => {
    // Read first, so that the name of the session is known to whoever gets the line.
    const events = from === 'output' ? reader.read(line) : [];
    onLine?.(line, from);
    for (const event of events) onEvent?.(event);
  });
  const result = program.ended.then((ending): Result => {
    try {
      tidyUp?.();
    } catch {
      // Somebody can hold a file for a moment. That is no reason to lose the answer.
    }
    const own = reader.result(ending);
    const { stopped, left, unsure } = ending;
    const more = {
      ...(left.length ? { left } : {}),
      ...(unsure === undefined ? {} : { unsure }),
    };
    if (stopped === undefined) return { ...own, ...more };
    const { text, cost } = own;
    const early = { ok: false, failure: 'other', reason: stopped, text, cost } satisfies EndedEarly;
    return { ...early, ...more };
  });
  return {
    get id() {
      return reader.id;
    },
    get traces() {
      return program.traces;
    },
    result,
    look: program.look,
    stop: program.stop,
  };
}

/** Makes an agent out of an adapter. */
export function createAgent(adapter: Adapter): Agent {
  const secrets = secretsIn(adapter.env);
  return {
    name: adapter.name,
    secrets,
    version: adapter.version,
    check: async (folder) => {
      try {
        return await adapter.check(folder);
      } catch (error) {
        // It can have the words of the agent in it.
        const { message, next } = asProblem(error);
        const hidden = new Secrets(secrets);
        throw new Problem(hidden.clean(message), hidden.clean(next));
      }
    },
    start: (task, listener) => startSession(adapter, task, undefined, listener),
    continue: (sessionId, task, listener) => startSession(adapter, task, sessionId, listener),
  };
}
