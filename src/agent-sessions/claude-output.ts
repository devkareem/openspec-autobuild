// Reads what Claude Code prints with "--output-format stream-json", and says why a session ended early.
import { whyItFailed } from '../programs/index.js';
import type { Reader } from './adapter.js';
import type { AgentEvent, EndedEarly, Failure, Payer, Result, Task } from './contract.js';
import { isPart, numberIn, partIn, partsIn, textIn, type Part } from './parts.js';
import type { Ending } from './program.js';

/** The kinds of errors that Claude Code names itself. All others say nothing about what to do. */
const KINDS: Record<string, Failure> = {
  rate_limit: 'limit',
  overloaded: 'limit',
  server_error: 'limit',
  billing_error: 'no money',
  authentication_failed: 'refused',
  oauth_org_not_allowed: 'refused',
  account_on_hold: 'refused',
  cloud_credential_error: 'refused',
  model_not_found: 'refused',
};

/** A used-up budget has the same kind as a usage limit, and only the words tell them apart. */
const BUDGET =
  /spend(?:ing)? limit|credit|budget|hit your (?:org|team|channel|individual|monthly)/i;

/** It does not know the session, or its context is full. */
const isLost = (text: string) => /no conversation found|prompt is too long/i.test(text);

/** What a tool is used for, from the part of its input that a person understands best. */
const about = (input: Part | undefined) =>
  ['description', 'command', 'file_path', 'path', 'pattern', 'query', 'url', 'prompt', 'skill']
    .map((key) => textIn(input, key))
    .find((text) => text !== undefined) ?? '';

export class ClaudeOutput implements Reader {
  id: string | undefined;
  /** The first message of a session, with its settings. */
  settings: Part | undefined;
  /** Only the login of a person has a date on which it ends. Other ways to sign in never have one. */
  signedInWithLogin = false;
  readonly #task: Pick<Task, 'schema'>;
  readonly #pays: Payer;
  #result: Part | undefined;
  #text = '';
  #data: unknown;
  #kind: string | undefined;
  #limit: Part | undefined;

  constructor(task: Pick<Task, 'schema'>, pays: Payer, id?: string) {
    this.#task = task;
    this.#pays = pays;
    this.id = id;
  }

  read(line: string): AgentEvent[] {
    let message: unknown;
    try {
      message = JSON.parse(line);
    } catch {
      return [];
    }
    if (!isPart(message)) return [];
    this.id = textIn(message, 'session_id') ?? this.id;
    switch (textIn(message, 'type')) {
      case 'system':
        return this.#system(message);
      case 'rate_limit_event':
        this.#limit = partIn(message, 'rate_limit_info');
        return [];
      case 'assistant':
        return this.#assistant(message);
      case 'user':
      case 'stream_event':
      case 'tool_progress':
        return [{ kind: 'working' }];
      case 'result':
        this.#result = message;
        // Work in the background can add short or empty results after the answer.
        this.#text = textIn(message, 'result') ?? this.#text;
        this.#data = message.structured_output ?? this.#data;
        this.signedInWithLogin ||= textIn(message, 'credential_expires_at') !== undefined;
        return [];
      default:
        return [];
    }
  }

  #system(message: Part): AgentEvent[] {
    const delay = numberIn(message, 'retry_delay_ms');
    switch (textIn(message, 'subtype')) {
      case 'init':
        this.settings = message;
        return [];
      case 'api_retry':
        return [
          {
            kind: 'waiting',
            reason: `its service answers "${textIn(message, 'error') ?? 'error'}"`,
            ...(delay === undefined ? {} : { ms: delay }),
          },
        ];
      case 'thinking_tokens':
        return [{ kind: 'working' }];
      default:
        return [];
    }
  }

  #assistant(message: Part): AgentEvent[] {
    this.#kind = textIn(message, 'error');
    // Claude Code writes its own errors as if the model had said them.
    if (this.#kind !== undefined) return [];
    const events = partsIn(partIn(message, 'message'), 'content').flatMap((part): AgentEvent[] => {
      const text = textIn(part, 'text')?.trim();
      if (textIn(part, 'type') === 'text' && text) return [{ kind: 'text', text }];
      if (textIn(part, 'type') !== 'tool_use') return [];
      return [
        {
          kind: 'tool',
          name: textIn(part, 'name') ?? 'a tool',
          about: about(partIn(part, 'input')),
        },
      ];
    });
    return events.length ? events : [{ kind: 'working' }];
  }

  result({ code, errors }: Pick<Ending, 'code' | 'errors'>): Result {
    const result = this.#result;
    const ended = { text: this.#text, cost: numberIn(result, 'total_cost_usd') };
    const early = (failure: Failure, reason: string): EndedEarly => {
      const next = this.#next(failure);
      const until = failure === 'limit' ? this.#limitEnds() : undefined;
      return {
        ...{ ok: false, failure, reason: reason.trim(), ...ended },
        ...(next === undefined ? {} : { next }),
        ...(until === undefined ? {} : { until }),
      };
    };
    if (!result) {
      const why = whyItFailed({ code, out: '', err: errors });
      return early(isLost(errors) ? 'lost session' : 'other', `It ended without a result: ${why}`);
    }
    // "success" only means that nothing broke inside of Claude Code. A limit has it too.
    if (result.is_error !== false || textIn(result, 'subtype') !== 'success') {
      const list = Array.isArray(result.errors) ? result.errors : [];
      const said = list.filter((entry) => typeof entry === 'string').join(' ') || undefined;
      const why =
        textIn(result, 'result') ?? said ?? textIn(result, 'subtype') ?? 'an unknown error';
      return early(this.#failure(result, why), why);
    }
    if (textIn(result, 'stop_reason') === 'refusal')
      return early('other', `The model did not want to do this: ${this.#text}`);
    if (this.#task.schema && this.#data === undefined)
      return early('other', 'It gave no structured answer.');
    return { ok: true, data: this.#data, ...ended };
  }

  #failure(result: Part, why: string): Failure {
    if (textIn(result, 'startup_failure_reason') === 'resume_target_not_found' || isLost(why))
      return 'lost session';
    const status = numberIn(result, 'api_error_status');
    if (status === 402 || textIn(this.#limit, 'errorCode') === 'credits_required')
      return 'no money';
    const failure = KINDS[this.#kind ?? ''] ?? 'other';
    // With a time at which it starts anew, waiting helps also for a budget.
    if (failure === 'limit' && BUDGET.test(why) && !/\bresets\b/i.test(why)) return 'no money';
    return failure === 'other' && status !== undefined && status >= 500 ? 'limit' : failure;
  }

  #next(failure: Failure): string | undefined {
    if (failure === 'no money')
      return 'Add money or raise the limit in the account that pays: https://claude.ai/settings/usage for a subscription, https://platform.claude.com/settings/billing for an API key.';
    if (failure !== 'refused') return undefined;
    if (this.#kind === 'model_not_found') return 'Choose a model that your account can use.';
    return this.#pays === 'key'
      ? 'Set a key that works in ANTHROPIC_API_KEY.'
      : 'Sign in with: claude auth login';
  }

  #limitEnds(): number | undefined {
    const seconds = numberIn(this.#limit, 'resetsAt');
    return textIn(this.#limit, 'status') === 'rejected' && seconds !== undefined
      ? seconds * 1000
      : undefined;
  }
}
