// Tries the checks of a plan, one after another, before anything is built.
//
// Everything runs in a copy of the last commit that is thrown away, so nothing has to be undone afterward. Only what
// is outside of the project, such as a database, could be harmed. That is why the person is asked about it before.
import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  alone,
  atRest,
  MINUTE,
  runCommand,
  SECOND,
  type CommandSettings,
} from '../agent-sessions/index.js';
import { Problem, some } from '../messages/index.js';
import { runFolders } from '../run-folder/index.js';
import {
  environmentOfProject,
  filesOfCommit,
  freshCopy,
  notCommitted,
  throwAway,
  watchContainers,
} from '../safe-workspace/index.js';
import { digest } from './disk.js';
import { hiding } from './hide.js';
import { AGAIN, PLAN } from './field.js';
import type { Check, Plan } from './file.js';
import { readNow, showTimes } from './fill.js';
import { checksIn, folderFor, Memory, type Standing, type Tried } from './known.js';
import type { Asking } from './talk.js';
import { givenTo, textsOfCommit, type Given } from './values.js';

const many = (count: number, word: string) => (count === 1 ? `1 ${word}` : `${count} ${word}s`);

/** If it failed and nobody has decided what to do about it. */
const isUndecided = (check: Check, { is }: Standing) =>
  is === 'failed' && !check.repairFirst && check.try;

/**
 * What prepares the copy and does not work yet. Nothing else is tried as long as that is so and the person has not
 * decided about it. One with "try: false" is passed over, and then the others show if they need it.
 */
export const missingFor = ({ checks }: Plan, memory: Memory, given: Given): Check | undefined =>
  checks.find((check) => {
    const standing = memory.standingOf(check, given);
    return (
      check.prepares &&
      check.try &&
      (standing.is === 'open' || standing.is === 'new' || isUndecided(check, standing))
    );
  });

/** What has to run next in a fresh copy, in which these commands ran already. What prepares it comes first. */
export function nextOf(
  plan: Plan,
  memory: Memory,
  given: Given,
  ran: ReadonlySet<string>,
): Check | undefined {
  const canRun = (check: Check) => {
    const { is } = memory.standingOf(check, given);
    const isAllowed = is === 'not tried' || is === 'passed' || is === 'failed';
    return check.try && isAllowed && !ran.has(check.command);
  };
  // One that failed is tried again, because the person has most likely done something about it.
  const isWanted = (check: Check) => {
    const standing = memory.standingOf(check, given);
    return canRun(check) && (standing.is === 'not tried' || isUndecided(check, standing));
  };
  const wanted = plan.checks.filter(isWanted);
  if (wanted.length === 0) return undefined;
  const first = plan.checks.find((check) => check.prepares && canRun(check));
  if (first) return first;
  return missingFor(plan, memory, given) ? undefined : wanted[0];
}

const logsIn = (folder: string) => join(folder, 'logs');
const logsOf = (project: string) => logsIn(folderFor(project));

/** The name of its log. The end tells apart two checks whose names have the same letters. */
const logOf = ({ name, command }: Check) =>
  `${(name.toLowerCase().match(/[a-z0-9]+/g) ?? ['check']).join('-')}-${digest(name + command).slice(0, 4)}.log`;

const stopped = () =>
  new Problem(
    'You stopped it. What was tried before is in the plan.',
    `To go on, ${AGAIN}. If a check takes too long for you, write "try: false" at it in ${PLAN}. Then it is shown as not tried.`,
  );

/** Where it runs, and with what. */
interface Place extends Pick<CommandSettings, 'folder' | 'env' | 'hide'> {
  signal: AbortSignal;
}

export interface Trying extends Asking {
  /** For tests in which no program has to run. */
  run?: typeof runCommand;
  /** The same, so that no test sees what else runs on this computer. */
  containers?: typeof watchContainers;
}

async function tryOne(
  check: Check,
  settings: Trying,
  place: Place,
  newContainers: () => Promise<string[]>,
): Promise<Tried> {
  const { project, onNews, run = runCommand } = settings;
  const { command, minutes } = check;
  const { outcome, code, took, end, log, left } = await run({
    ...{ ...place, command, longest: minutes * MINUTE },
    ...{ place: logsOf(project), log: logOf(check) },
  });
  const containers = await newContainers();
  if (containers.length)
    onNews?.(
      `  These containers run since then, and nobody ends them for you: ${containers.join(', ')}. If you do not need them, stop them. Otherwise the next try can find a port in use.`,
    );
  if (outcome === 'stopped') throw stopped();
  const seconds = Math.max(1, Math.round(took / SECOND));
  const failed =
    outcome === 'passed'
      ? undefined
      : outcome === 'too long'
        ? `It did not end within ${many(minutes, 'minute')}, and was stopped.`
        : code === null
          ? 'It could not be started.'
          : `It ended with code ${code}.`;
  onNews?.(
    failed === undefined
      ? `  It passed after ${many(seconds, 'second')}.`
      : `  It FAILED after ${many(seconds, 'second')}. ${failed}`,
  );
  if (left.length)
    onNews?.(`  It left these programs running, and they were stopped: ${left.join(', ')}`);
  return { seconds, ...(failed === undefined ? {} : { failed }), output: end, log };
}

/** A copy that stays is no reason to stop anything, but the person should know where it is. */
async function discard(copy: string, onNews: Asking['onNews']): Promise<void> {
  if (await throwAway(copy)) return;
  onNews?.(
    `This copy cannot be removed now: ${copy}. Nobody needs anything in it, so you can delete it yourself. Otherwise the next start tries it again.`,
  );
}

/** Ctrl+C, the end of the computer, and a terminal that is closed. */
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

/** Tries every check that may run and was not tried yet. */
export async function tryAll(settings: Trying): Promise<void> {
  const { project, onNews, containers = watchContainers } = settings;
  const { plan } = readNow(project);
  const now = givenTo(project, plan);
  if (!nextOf(plan, await Memory.of(project), now, new Set())) return;
  onNews?.(
    'The checks are tried now, one after another, in a copy of your last commit that is thrown away afterward. To stop, press Ctrl+C.',
  );
  const missing = (await notCommitted(project)).filter((file) => !file.endsWith(PLAN));
  if (missing.length)
    onNews?.(
      `These files are not committed, so the checks are tried without them, and a run would not have them either: ${some(missing)}`,
    );
  if (now.notRead.length)
    onNews?.(
      `Nobody looks into these files of your plan, because they are no text, larger than 256 KB, or more than 1 MB together. So what a check prints of them is shown, and is in its log: ${some(now.notRead)}`,
    );
  const copy = join(folderFor(project), `copy-${randomBytes(2).toString('hex')}`);
  const stop = new AbortController();
  const onStop = () => {
    stop.abort();
  };
  // Otherwise only this program would end, and not the check. A second time ends it at once.
  for (const signal of SIGNALS) process.once(signal, onStop);
  try {
    const folder = await freshCopy(project, copy, plan.files);
    // From the copy itself, so that what is found out is about exactly this, whatever the person does meanwhile. A
    // check can change everything in there, so all of it is read before the first one.
    const memory = await Memory.of(project, folder);
    const given = givenTo(folder, plan);
    const commit = textsOfCommit(folder, await filesOfCommit(folder));
    const hide = hiding(given.passed, given.named, commit);
    const place = { folder, env: environmentOfProject(plan.values), hide, signal: stop.signal };
    const newContainers = await containers(copy, place.env);
    const ran = new Set<string>();
    for (;;) {
      const check = nextOf(readNow(project).plan, memory, given, ran);
      if (!check) break;
      const { name, command, minutes } = check;
      ran.add(command);
      onNews?.(`Trying "${name}", for ${many(minutes, 'minute')} at most: ${given.hide(command)}`);
      memory.noteTry(check, await tryOne(check, settings, place, newContainers), given);
      showTimes(project, memory, given);
    }
  } catch (error) {
    // The system tells Git too that the person pressed Ctrl+C, and then the copy fails.
    throw stop.signal.aborted ? stopped() : error;
  } finally {
    for (const signal of SIGNALS) process.off(signal, onStop);
    await discard(copy, onNews);
  }
}

const copiesIn = (folder: string) =>
  existsSync(folder)
    ? readdirSync(folder)
        .filter((name) => name.startsWith('copy-'))
        .map((name) => join(folder, name))
    : [];

/** If a start that was interrupted has left something. */
export const isLeft = (project: string) => copiesIn(folderFor(project)).length > 0;

/** Ends the programs that it has left, and removes the copy in which they work. */
export const tidyUp = ({ project, onNews }: Asking): Promise<void> =>
  atRest(logsOf(project), async () => {
    for (const copy of copiesIn(folderFor(project))) await discard(copy, onNews);
  });

/** The copies that starts had left which were interrupted. */
export interface Left {
  removed: string[];
  /** Somebody uses these now, or may not remove them. */
  kept: string[];
}

/**
 * The same for every project of this person, because such a copy has files of theirs in it, such as their .env. They can
 * have deleted the project meanwhile. One in which the checks are tried now stays, and is not named.
 */
export async function removeLeft(): Promise<Left> {
  const left: Left = { removed: [], kept: [] };
  const busy = new Problem('Its checks are tried now.', 'Wait until that is done.');
  for (const folder of runFolders().map(checksIn)) {
    if (copiesIn(folder).length === 0) continue;
    const remove = () =>
      atRest(logsIn(folder), async () => {
        for (const copy of copiesIn(folder))
          ((await throwAway(copy)) ? left.removed : left.kept).push(copy);
      });
    await alone(folder, busy, remove).catch((error: unknown) => {
      if (error !== busy) throw error;
    });
  }
  return left;
}
