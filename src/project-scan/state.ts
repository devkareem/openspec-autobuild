import type { Change } from '../openspec/index.js';

export type State = 'ready' | 'started' | 'built but not proven' | 'not ready';

/** Why a change is in its state, and what to do next. */
export interface Reason {
  message: string;
  next: string;
}

const RENAME =
  'Give the folder of this change a name of small letters, numbers and hyphens first, and scan again.';

/** Names like these mean nothing else in a command line. */
const PLAIN = /^\w[\w.-]*$/;

/**
 * The name of a change for a command, with quotes when it needs them. OpenSpec itself makes only names
 * without. A folder can have any name, and some would run as a command of their own, also in quotes.
 */
function forCommand(name: string): string | undefined {
  if (PLAIN.test(name)) return name;
  return /^[\p{L}\p{N}_][\p{L}\p{M}\p{N} _.,()&%+'-]*$/u.test(name) ? `"${name}"` : undefined;
}

function whatStopsIt(change: Change, command: string): Reason[] {
  const name = forCommand(change.name);
  const using = (step: (name: string) => string) => (name === undefined ? RENAME : step(name));
  const reasons = change.missing.map(({ artifact, file }) => ({
    message: file.includes('*') ? `There is no file ${file} yet.` : `The file ${file} is missing.`,
    next: PLAIN.test(artifact)
      ? using(
          (name) =>
            `Let your coding agent write it. This command tells it how: ${command} instructions ${artifact} --change ${name}`,
        )
      : 'Let your coding agent write it, the way the schema of this change describes it.',
  }));
  // Without its files, or when OpenSpec cannot read the change, the number of tasks says nothing.
  const readable = !change.missing.length && !change.faults.some((f) => f.seenWith === 'status');
  if (readable && change.planned === 0)
    reasons.push({
      message: 'It has no tasks, so nobody could tell when it is finished.',
      next: 'Write its tasks as lines such as "- [ ] 1.1 Say hello", in the file where its schema keeps them.',
    });
  for (const { message, seenWith } of change.faults)
    reasons.push({
      message,
      next: using((name) =>
        seenWith === 'status'
          ? `Correct it, then look again with: ${command} status --change ${name}`
          : `Correct it, then check it with: ${command} validate ${name} --strict`,
      ),
    });
  return reasons;
}

/** What stops a change comes first: a change with an error cannot be checked either. */
export function judge(change: Change, command: string): { state: State; reasons: Reason[] } {
  const reasons = whatStopsIt(change, command);
  if (reasons.length) return { state: 'not ready', reasons };
  if (change.finished === 0) return { state: 'ready', reasons };
  if (change.finished < change.planned) return { state: 'started', reasons };
  return {
    state: 'built but not proven',
    reasons: [
      {
        message: 'Every task is ticked, but a tick is only a claim.',
        next: 'It needs checks and a review, and no new build.',
      },
    ],
  };
}
