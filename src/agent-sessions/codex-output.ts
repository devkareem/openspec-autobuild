// Reads what Codex prints with "codex exec --json", and says why a session ended early.
import { whyItFailed } from '../programs/index.js';
import type { Reader } from './adapter.js';
import type { AgentEvent, EndedEarly, Failure, Payer, Result, Task } from './contract.js';
import { isPart, partIn, partsIn, textIn, type Part } from './parts.js';
import type { Ending } from './program.js';

/**
 * Codex says only in words why it stopped. These are the words of its own code, and the first ones that fit
 * count: the text about a usage limit also names credits.
 */
const WORDS: [Failure, RegExp][] = [
  ['lost session', /no rollout found for thread|no thread with id|ran out of room in the model/i],
  ['limit', /hit your usage limit/i],
  ['no money', /quota exceeded|out of credits|spend (?:cap|limit)/i],
  [
    'refused',
    /not logged in|sign in again|login is required|status 40[13]\b|upgrade to plus|model\b.* (?:does not exist|is not supported)/i,
  ],
  [
    'limit',
    /rate limit|status:? (?:408|429|5\d\d)\b|at capacity|capacity (?:is )?unavailable|high demand|stream disconnected|connection failed|reading the server response|request timed out/i,
  ],
];

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** Such as "try again at 3:05 PM" for today, or "Jan 5th, 2027 3:05 PM". It is the time of this computer. */
function limitEnds(text: string, now: number): number | undefined {
  const found =
    /try again at (?:(\w{3}) (\d{1,2})\w\w, (\d{4}) )?(\d{1,2}):(\d\d) ([AP])M/i.exec(text) ?? [];
  const [all, month, day, year, hour, minute, half] = found;
  if (all === undefined) return undefined;
  const today = new Date(now);
  const date = month
    ? ([Number(year), MONTHS.indexOf(month), Number(day)] as const)
    : ([today.getFullYear(), today.getMonth(), today.getDate()] as const);
  const hours = (Number(hour) % 12) + (half?.toUpperCase() === 'P' ? 12 : 0);
  return new Date(...date, hours, Number(minute)).getTime();
}

/** An error of the service can come as the JSON that it sent. */
function inWords(message: string): string {
  try {
    const answer: unknown = JSON.parse(message);
    if (isPart(answer))
      return textIn(partIn(answer, 'error'), 'message') ?? textIn(answer, 'detail') ?? message;
  } catch {
    // Most are plain text.
  }
  return message;
}

/** The command alone. Codex puts the path of the shell before it. */
const inShell = (command: string) =>
  command.replace(/^(?:"[^"]+"|\S+) (?:-Command|-NoProfile -Command|-l?c) /, '');

/** What a person understands best about a tool. Codex reports many small steps that say nothing. */
function toolIn(item: Part): AgentEvent | undefined {
  switch (textIn(item, 'type')) {
    case 'command_execution':
      return { kind: 'tool', name: 'Shell', about: inShell(textIn(item, 'command') ?? '') };
    case 'file_change': {
      const files = partsIn(item, 'changes').flatMap((change) => textIn(change, 'path') ?? []);
      return { kind: 'tool', name: 'Edit', about: files.join(', ') };
    }
    case 'mcp_tool_call': {
      const name = [textIn(item, 'server'), textIn(item, 'tool')].filter(Boolean).join('.');
      return { kind: 'tool', name: name || 'a tool', about: '' };
    }
    case 'collab_tool_call': {
      const name = textIn(item, 'tool') ?? 'another agent';
      return { kind: 'tool', name, about: textIn(item, 'prompt') ?? '' };
    }
    case 'web_search':
      return { kind: 'tool', name: 'Web search', about: textIn(item, 'query') ?? '' };
    default:
      return undefined;
  }
}

export class CodexOutput implements Reader {
  id: string | undefined;
  /** Nobody decides what is allowed, so everything is refused that needs a decision. */
  asksPerson = false;
  readonly #task: Pick<Task, 'schema'>;
  readonly #pays: Payer;
  readonly #now: () => number;
  readonly #seen = new Set<string>();
  /**
   * How the turn ended: well, or why not. The last word of Codex about it counts, because it also reports
   * errors that are over again. Undefined as long as it says nothing.
   */
  #end: { why?: string } | undefined;
  #text = '';
  #warning: string | undefined;

  constructor(task: Pick<Task, 'schema'>, pays: Payer, now: () => number, id?: string) {
    this.#task = task;
    this.#pays = pays;
    this.#now = now;
    this.id = id;
  }

  read(line: string): AgentEvent[] {
    let event: unknown;
    try {
      event = JSON.parse(line);
    } catch {
      return [];
    }
    if (!isPart(event)) return [];
    switch (textIn(event, 'type')) {
      case 'thread.started':
        this.id = textIn(event, 'thread_id') ?? this.id;
        return [];
      // This comes before the service has answered, so it does not show yet that Codex works.
      case 'turn.started':
        this.#end = undefined;
        return [];
      case 'turn.completed':
        this.#end = {};
        return [];
      case 'turn.failed':
        this.#end = { why: textIn(partIn(event, 'error'), 'message') ?? 'an unknown error' };
        return [];
      case 'error':
        return this.#trouble(textIn(event, 'message') ?? 'an unknown error');
      case 'item.started':
      case 'item.updated':
      case 'item.completed':
        return this.#item(partIn(event, 'item') ?? {}, event.type === 'item.completed');
      default:
        return [];
    }
  }

  /** Codex tries some times by itself, and without a network it waits for as long as that takes. */
  #trouble(message: string): AgentEvent[] {
    const [, how, why] = /^Reconnecting\.\.\. (.*?)(?: \((.*)\))?$/s.exec(message) ?? [];
    if (how === undefined) {
      this.#end = { why: message };
      return [];
    }
    const reason = `its service cannot be reached: ${why ?? how}`;
    // It tries again within seconds, such as "2/5". So being quiet for long is still a bad sign then.
    return [{ kind: 'waiting', reason, ...(/^\d+\/\d+$/.test(how) ? { ms: 0 } : {}) }];
  }

  #item(item: Part, isCompleted: boolean): AgentEvent[] {
    const type = textIn(item, 'type');
    if (type === 'error') {
      this.#warning = textIn(item, 'message');
      return [];
    }
    if (type === 'agent_message') {
      const text = textIn(item, 'text')?.trim();
      if (!isCompleted || !text) return [{ kind: 'working' }];
      this.#text = text;
      return [{ kind: 'text', text }];
    }
    const id = textIn(item, 'id') ?? '';
    const isNew = !this.#seen.has(id);
    this.#seen.add(id);
    return [(isNew ? toolIn(item) : undefined) ?? { kind: 'working' }];
  }

  result({ code, errors }: Pick<Ending, 'code' | 'errors'>): Result {
    this.asksPerson = /configured to ask a human/i.test(errors);
    // Codex counts only words and not money, so nobody knows the cost.
    const ended = { text: this.#text, cost: undefined };
    const early = (failure: Failure, reason: string): EndedEarly => {
      const next = this.#next(failure, reason);
      const until = failure === 'limit' ? limitEnds(reason, this.#now()) : undefined;
      return {
        ...{ ok: false, failure, reason: reason.trim(), ...ended },
        ...(next === undefined ? {} : { next }),
        ...(until === undefined ? {} : { until }),
      };
    };
    if (!this.#end) {
      const why = whyItFailed({ code, out: '', err: errors });
      const before = this.#warning === undefined ? '' : ` It had warned: ${this.#warning}`;
      return early(failureIn(why), `It ended without a result: ${why}${before}`);
    }
    if (this.#end.why !== undefined) {
      const why = inWords(this.#end.why);
      return early(failureIn(why), why);
    }
    if (!this.#task.schema) return { ok: true, data: undefined, ...ended };
    const data = answerIn(this.#text);
    return data ? { ok: true, data, ...ended } : early('other', 'It gave no structured answer.');
  }

  #next(failure: Failure, reason: string): string | undefined {
    if (failure === 'no money')
      return 'Add credits or raise the limit in the account that pays: https://chatgpt.com/settings/usage for a ChatGPT plan, https://platform.openai.com/settings/organization/billing for an API key.';
    if (failure !== 'refused') return undefined;
    if (/\bmodel\b/i.test(reason)) return 'Choose a model that your account can use.';
    if (/upgrade/i.test(reason)) return 'Use a plan that has Codex, or an API key.';
    return this.#pays === 'key'
      ? 'Set a key that works in CODEX_API_KEY.'
      : 'Sign in with: codex login';
  }
}

const failureIn = (text: string): Failure =>
  WORDS.find(([, words]) => words.test(text))?.[0] ?? 'other';

/** With a schema, the last message is the answer as JSON. */
function answerIn(text: string): Part | undefined {
  try {
    const answer: unknown = JSON.parse(text);
    return isPart(answer) ? answer : undefined;
  } catch {
    return undefined;
  }
}
