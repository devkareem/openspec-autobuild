// An agent for tests. It plays a list of steps for each call, costs nothing, and does the same every
// time. It is a real program, so everything around an agent is tested with it too.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Adapter } from '../../src/agent-sessions/adapter.ts';
import type {
  Agent,
  AgentEvent,
  Failure,
  Result,
  Task,
} from '../../src/agent-sessions/contract.ts';
import { isPart } from '../../src/agent-sessions/parts.ts';
import type { Play } from './play.ts';

export type ScriptedStep =
  | Play
  | { say: string }
  | { use: string; about?: string }
  | { waits: string; ms?: number }
  /** The agent does not know any session from now on. */
  | { forget: true }
  | { end: ScriptedEnd };

export type ScriptedCall = ScriptedStep[];

interface ScriptedEnd {
  text?: string;
  data?: unknown;
  /** Of the whole session, as real agents report it. */
  cost?: number;
  failure?: Failure;
  reason?: string;
  next?: string;
  until?: number;
}

export interface ReceivedCall {
  prompt: string;
  folder: string;
  sessionId?: string;
  readOnly?: boolean;
  schema?: object;
  budget?: number;
}

/** What each call was given, in order. */
export const receivedIn = (folder: string) =>
  readdirSync(folder)
    .filter((name) => name.startsWith('call-'))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .map((name) => JSON.parse(readFileSync(join(folder, name), 'utf8')) as ReceivedCall);

/** With checks, it has other calls for a task that asks for the checks of a project, in a folder of their own. */
export const writeScript = (
  folder: string,
  calls: readonly ScriptedCall[],
  checks?: readonly ScriptedCall[],
) => {
  writeFileSync(join(folder, 'script.json'), JSON.stringify(calls));
  if (!checks) return;
  mkdirSync(join(folder, 'checks'), { recursive: true });
  writeScript(join(folder, 'checks'), checks);
};

function reader(task: Task) {
  let id: string | undefined;
  let end: ScriptedEnd | undefined;
  return {
    get id() {
      return id;
    },
    read(line: string): AgentEvent[] {
      let event: unknown;
      try {
        event = JSON.parse(line);
      } catch {
        return [];
      }
      if (!isPart(event)) return [];
      if (typeof event.session === 'string') id = event.session;
      if (typeof event.end === 'object') end = event.end as ScriptedEnd;
      if (typeof event.say === 'string') return [{ kind: 'text', text: event.say }];
      if (typeof event.waits === 'string') {
        const ms = typeof event.ms === 'number' ? { ms: event.ms } : {};
        return [{ kind: 'waiting', reason: event.waits, ...ms }];
      }
      if (typeof event.use !== 'string') return [];
      const about = typeof event.about === 'string' ? event.about : '';
      return [{ kind: 'tool', name: event.use, about }];
    },
    result({ code, errors }: { code: number | null; errors: string }): Result {
      const { text = '', cost, data, failure, reason = '', next, until } = end ?? {};
      const early = (kind: Failure, why: string): Result => ({
        ...{ ok: false, failure: kind, reason: why, text, cost },
        ...(next === undefined ? {} : { next }),
        ...(until === undefined ? {} : { until }),
      });
      if (!end) return early('other', `It ended with code ${String(code)}: ${errors.trim()}`);
      if (failure) return early(failure, reason);
      if (task.schema && data === undefined) return early('other', 'It gave no structured answer.');
      return { ok: true, text, cost, data };
    },
  };
}

/** How the program starts the scripted agent. `folder` holds the script and what was received. */
export const scriptedAdapter = (folder: string, more: Partial<Adapter> = {}): Adapter => ({
  name: 'Scripted agent',
  env: process.env,
  version: () => Promise.resolve('1.0.0'),
  check: () =>
    Promise.resolve({
      ...{ name: 'Scripted agent', version: '1.0.0', pays: 'Nobody pays.', cost: undefined },
      cannot: [],
    }),
  open: ({ folder: cwd, ...task }, sessionId) => ({
    command: {
      file: process.execPath,
      args: [join(import.meta.dirname, 'program.ts'), folder, ...(sessionId ? [sessionId] : [])],
      env: process.env,
      folder: cwd,
      input: JSON.stringify(task),
    },
    reader: reader({ ...task, folder: cwd }),
  }),
  ...more,
});

export type { Agent };
