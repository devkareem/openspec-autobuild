// The containers of this computer. It only asks "docker ps" and "docker inspect", and changes nothing.
import { homedir } from 'node:os';
import { SECOND } from '../agent-sessions/index.js';
import { findOnPath, run } from '../programs/index.js';
import { lines } from './git.js';

export interface Container {
  id: string;
  name: string;
  /** It runs now. One that waits for its next start does not. */
  isUp: boolean;
  /** All times are from Docker, in milliseconds since 1970. */
  created: number;
  started: number;
  /** When it stopped last, if it ever did. */
  finished: number | undefined;
  /** How often Docker has started it again by itself since somebody started it. */
  restarts: number;
  /** The folder that Docker Compose started it from. */
  folder: string | undefined;
  /** The ports of this computer that lead to it. */
  ports: number[];
}

/**
 * Only what is needed. Everything that Docker knows about a container also has its variables, and so its
 * passwords.
 */
const ABOUT = `[${[
  ...['.Id', '.Name', '.State.Status', '.Created', '.State.StartedAt', '.State.FinishedAt'],
  ...['.RestartCount', '(index .Config.Labels "com.docker.compose.project.working_dir")'],
  ...['.HostConfig.PortBindings', '.NetworkSettings.Ports'],
]
  .map((part) => `{{json ${part}}}`)
  .join(',')}]`;

type Bindings = Record<string, { HostPort?: string }[] | null> | null;

/** Nothing for a line that is not from this question, such as a warning. */
function parse(line: string): Container | [] {
  if (!line.startsWith('["')) return [];
  const [id, name, status, created, started, finished, restarts, folder, ...bindings] = JSON.parse(
    line,
  ) as [string, string, string, string, string, string, number, string, Bindings, Bindings];
  // Something that never happened is in the year 1.
  const ended = Date.parse(finished);
  const ports = bindings
    .flatMap((all) => Object.values(all ?? {}).flatMap((one) => one ?? []))
    .map(({ HostPort }) => Number(HostPort));
  return {
    ...{ id, name: name.replace(/^\//, ''), isUp: status === 'running' },
    ...{ created: Date.parse(created), started: Date.parse(started) },
    ...{ finished: ended > 0 ? ended : undefined, restarts, folder: folder || undefined },
    ports: [...new Set(ports)].filter((port) => port > 0),
  };
}

const UNITS: Record<string, number> = {
  ...{ second: 1, minute: 60, hour: 3600, day: 86_400 },
  ...{ week: 7 * 86_400, month: 30 * 86_400, year: 365 * 86_400 },
};

/**
 * For how long a container runs at least, in milliseconds, from a text such as "Up 3 hours (healthy)" or "Up
 * About a minute". Docker rounds, so half of the unit is not certain. Nothing is certain for a text that nobody
 * knows, or for one that somebody has paused.
 */
export function upFor(status: string): number {
  if (status.includes('(Paused)')) return 0;
  const [, count, unit = ''] =
    /^Up (?:(\d+)|About an?) (second|minute|hour|day|week|month|year)s?\b/.exec(status) ?? [];
  return Math.max(0, Number(count ?? 1) - 0.5) * (UNITS[unit] ?? 0) * SECOND;
}

/** On a busy computer, Docker can need many seconds. After this time, it is as good as gone for everybody. */
const LONGEST = 60 * SECOND;
/** Docker looks at one container after the other, and needs up to half a second for each. */
const AT_ONCE = 8;

export class Docker {
  readonly #file: string | undefined;
  readonly #env: NodeJS.ProcessEnv;

  constructor(env: NodeJS.ProcessEnv) {
    this.#file = findOnPath('docker', env);
    this.#env = env;
  }

  get isInstalled(): boolean {
    return this.#file !== undefined;
  }

  async #ask(...args: string[]) {
    const failed = { code: null, out: '', err: '' };
    if (this.#file === undefined) return failed;
    const options = { cwd: homedir(), env: this.#env, longest: LONGEST };
    return run(this.#file, args, options).catch(() => failed);
  }

  /**
   * The ids of those that are there and not stopped, each with the time that it runs for at least. This is one
   * quick question, whatever their number is. Undefined when Docker gives no answer.
   */
  async all(): Promise<Map<string, number> | undefined> {
    const format = '{{.ID}} {{.Status}}';
    const { code, out } = await this.#ask('ps', '--no-trunc', '--format', format);
    if (code !== 0) return undefined;
    return new Map(
      lines(out).map((line) => {
        const [id = '', ...status] = line.trim().split(' ');
        return [id, upFor(status.join(' '))];
      }),
    );
  }

  /** Everything about these, by id or by name. One that is not there any more is left out. */
  async about(which: readonly string[]): Promise<Container[]> {
    const parts = Array.from({ length: Math.ceil(which.length / AT_ONCE) }, (_, i) =>
      which.slice(i * AT_ONCE, (i + 1) * AT_ONCE),
    );
    const answers = await Promise.all(
      parts.map((part) => this.#ask('inspect', '--type', 'container', '--format', ABOUT, ...part)),
    );
    return answers.flatMap(({ out }) => lines(out).flatMap(parse));
  }
}
