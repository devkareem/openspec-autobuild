import { randomUUID } from 'node:crypto';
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

/** Reads the output of one call of an agent. */
export interface Reader {
  /** The agent's own name for the session, as soon as it is known. */
  readonly id: string | undefined;
  read: (line: string) => AgentEvent[];
  /** What came out, for an agent that ended by itself. */
  result: (ending: Ending) => Result;
}

/** Everything that is special about one agent. The rest is the same for all. */
export interface Adapter {
  readonly name: string;
  readonly secrets: Readonly<Record<string, string>>;
  check: (folder: string) => Promise<Ready>;
  /** How to start a session, or to continue the one with this id. */
  open: (task: Task, sessionId: string | undefined) => { command: Command; reader: Reader };
}

export function startSession(
  adapter: Pick<Adapter, 'open'>,
  task: Task,
  sessionId: string | undefined,
  { onEvent, onLine }: Listener = {},
): Session {
  const { command, reader } = adapter.open(task, sessionId);
  const program = startProgram(command, randomUUID(), (line, from) => {
    // Read first, so that the name of the session is known to whoever gets the line.
    const events = from === 'output' ? reader.read(line) : [];
    onLine?.(line, from);
    for (const event of events) onEvent?.(event);
  });
  const result = program.ended.then((ending): Result => {
    const own = reader.result(ending);
    if (ending.stopped === undefined) return own;
    const { text, cost } = own;
    return { ok: false, failure: 'other', reason: ending.stopped, text, cost } satisfies EndedEarly;
  });
  return {
    get id() {
      return reader.id;
    },
    result,
    look: program.look,
    stop: program.stop,
  };
}

/** Makes an agent out of an adapter. */
export const createAgent = (adapter: Adapter): Agent => ({
  name: adapter.name,
  secrets: adapter.secrets,
  check: adapter.check,
  start: (task, listener) => startSession(adapter, task, undefined, listener),
  continue: (sessionId, task, listener) => startSession(adapter, task, sessionId, listener),
});
