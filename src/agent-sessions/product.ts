// What the check before use does in the same way for each agent: find its program, look at its version and
// its options, and prove the rest with one tiny session.
import { randomInt } from 'node:crypto';
import { Problem } from '../messages/index.js';
import { behindBatchFile, findOnPath, isOlder, run, whyItFailed } from '../programs/index.js';
import { startSession, type Adapter } from './adapter.js';
import { MINUTE, type Clock } from './clock.js';
import type { EndedEarly, Task } from './contract.js';
import { isPart, textIn } from './parts.js';
import { notEnded } from './programs.js';
import { Secrets } from './secrets.js';
import { sentence } from './text.js';
import { watched } from './watch.js';

/** The program of an agent, as its maker offers it. */
export interface Product {
  name: string;
  /** Its name in PATH. */
  command: string;
  /** The page that explains how to install it. */
  install: string;
  /** What shows its options, such as `--help`. */
  help: readonly string[];
  /** What a run needs, and the option that shows that this version has it. */
  needed: Readonly<Record<string, string>>;
  oldest: string;
  /** What versions before the oldest one cannot do, when their options do not show it. */
  before?: string;
  /** The version whose output the tests hold. */
  tested: string;
  /** Commands for a person. */
  update: string;
  tryIt: string;
}

/** Those of the names that have a value, in the same order. On Windows, big and small letters are the same. */
export const setIn = (env: NodeJS.ProcessEnv, names: readonly string[]) =>
  names.flatMap((name) => {
    const found = Object.keys(env).find((key) => key.toUpperCase() === name);
    return found !== undefined && env[found] ? [found] : [];
  });

/** The values of these variables. They are kept only to replace them, in case a session prints its variables. */
export const secretsIn = (env: NodeJS.ProcessEnv, names: readonly string[]) =>
  Object.fromEntries(
    names.flatMap((name) => {
      const value = Object.entries(env).find(([key]) => key.toUpperCase() === name)?.[1];
      return value ? [[name, value]] : [];
    }),
  );

/** Look for it at each start, because agents update themselves. */
export function programOf(
  { name, command, install }: Product,
  env: NodeJS.ProcessEnv,
): { file: string; args: string[] } {
  const file = findOnPath(command, env);
  if (file === undefined)
    throw new Problem(
      `${name} was not found on this computer.`,
      `Install it as ${install} says, and try again.`,
    );
  const direct = behindBatchFile(file);
  if (!direct)
    throw new Problem(
      `${name} cannot be started without a person through the batch file ${file}.`,
      `Install it again as ${install} says, and try again.`,
    );
  return direct;
}

/** Asks the program itself, which starts no session. */
export async function versionOf(
  product: Product,
  env: NodeJS.ProcessEnv,
  folder: string,
): Promise<string> {
  const { file, args } = programOf(product, env);
  const answer = await run(file, [...args, '--version'], { cwd: folder, env });
  const version = /(?:^|\s)(\d+\.\d+\.\d+)\b/.exec(answer.out)?.[1];
  if (version !== undefined) return version;
  throw new Problem(
    `${product.name} did not tell its version: ${whyItFailed(answer)}`,
    `See if it works with: ${product.command} --version`,
  );
}

/** The version, when it has all options that a run needs. This starts no session either. */
export async function ableVersionOf(
  product: Product,
  env: NodeJS.ProcessEnv,
  folder: string,
): Promise<string> {
  const { name, needed, oldest, before, tested, update } = product;
  const version = await versionOf(product, env, folder);
  const { file, args } = programOf(product, env);
  const help = (await run(file, [...args, ...product.help], { cwd: folder, env })).out;
  const missing = Object.entries(needed)
    .filter(([, option]) => !new RegExp(`(?<![\\w-])${option}(?![\\w-])`).test(help))
    .map(([ability]) => ability);
  if (missing.length === 0 && before !== undefined && isOlder(version, oldest))
    missing.push(before);
  if (missing.length === 0) return version;
  const list = missing.join(', or ');
  throw isOlder(version, oldest)
    ? new Problem(
        `${name} ${version} is too old. It cannot ${list}. Version ${oldest} or newer is needed.`,
        `Update it with: ${update}`,
      )
    : new Problem(
        `${name} ${version} cannot ${list}. Version ${tested} can.`,
        `Update openspec-autobuild, or use that version of ${name}.`,
      );
}

/** Why the tiny session did not work, and what a person can do about it. */
function notReady(
  { name, tryIt }: Product,
  secrets: Secrets,
  { failure, reason: words, next, until }: EndedEarly,
): Problem {
  const reason = secrets.clean(words);
  const again = `${sentence(next ?? 'Repair this')} Then try again.`;
  switch (failure) {
    case 'refused':
      return /not logged in/i.test(reason)
        ? new Problem(`Nobody is signed in to ${name} on this computer.`, again)
        : new Problem(`The service of ${name} does not let you in: ${reason}`, again);
    case 'no money':
      return new Problem(`${name} has nothing left to pay with: ${reason}`, again);
    case 'limit':
      return new Problem(
        `${name} is installed, but its service does not answer now: ${reason}`,
        until === undefined
          ? 'Try again later.'
          : `Try again after ${new Date(until).toLocaleString('en-US')}.`,
      );
    default:
      return new Problem(
        `The tiny session of ${name} did not work: ${reason}`,
        `See if it works with: ${tryIt}`,
      );
  }
}

/**
 * One session in two calls, because only a second one shows that a session can be continued. Gives back what
 * it cost, when the agent says that.
 */
export async function proveWithTinySession(
  product: Product,
  version: string,
  { open, secrets }: Pick<Adapter, 'open' | 'secrets'>,
  {
    folder,
    clock,
    afterFirst,
  }: { folder: string; clock: Clock; /** Looks at more, and throws. */ afterFirst: () => void },
): Promise<number | undefined> {
  const word = `harbor-${randomInt(100, 1000)}`;
  const ask = async (task: Omit<Task, 'folder' | 'budget'>, sessionId?: string) => {
    const { session } = watched(
      (listener) => startSession({ open }, { ...task, folder, budget: 1 }, sessionId, listener),
      {},
      // Nobody wants to look at a check for an hour. It normally takes some seconds.
      { clock, silent: 5 * MINUTE, longestWait: 5 * MINUTE },
    );
    const result = await session.result;
    if (result.unsure !== undefined) throw notEnded(result.unsure);
    return { id: session.id, result };
  };
  const problem = (result: EndedEarly) => notReady(product, new Secrets(secrets), result);

  const first = await ask({
    prompt: `Remember this word: ${word}. Answer only with: ok`,
    name: 'Is it ready?',
  });
  if (!first.result.ok) throw problem(first.result);
  afterFirst();
  const second = await ask(
    {
      prompt: 'Which word did I ask you to remember?',
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['word'],
        properties: { word: { type: 'string' } },
      },
    },
    first.id,
  );
  const missing = (ability: string, why: string) =>
    new Problem(
      `${product.name} ${version} could not ${ability} in a tiny session: ${why}`,
      isOlder(product.tested, version)
        ? `Try again. If it stays, use version ${product.tested}, which this program was tested with.`
        : `Try again. If it stays, see if a newer version can do it: ${product.update}`,
    );
  if (!second.result.ok) {
    if (second.result.failure === 'lost session')
      throw missing('continue a session', second.result.reason);
    if (second.result.reason.includes('no structured answer'))
      throw missing('give a structured answer', second.result.reason);
    throw problem(second.result);
  }
  const answer = isPart(second.result.data) ? textIn(second.result.data, 'word') : undefined;
  if (answer?.includes(word) !== true)
    throw missing('continue a session', 'it did not remember what was said before.');
  return second.result.cost ?? first.result.cost;
}
