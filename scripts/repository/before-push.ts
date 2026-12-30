// Git starts this before each push, with the remote as arguments and one line for each branch:
// <local name> <local id> <remote name> <remote id>. An exit code other than 0 stops the push.
import { readFileSync } from 'node:fs';
import { oneLine, Problem } from '../../src/messages/index.ts';
import { addressesOf, isGitHub, isSame, whereIs } from './address.ts';
import { commitOf, git, MAIN, topOf, withoutSignIn } from './git.ts';
import { FIRST_PUSH } from './hook.ts';
import { asNext, explain, judge, nextFor, summary, wereFound } from './judge.ts';
import { readNames } from './private-things.ts';

const NONE = /^0+$/;
const branch = `refs/heads/${MAIN}`;

interface Sent {
  localId: string;
  remoteName: string;
  remoteId: string;
}

interface Remote {
  name: string;
  address: string;
  /** The main branch that it has now, or an empty text. */
  main: string;
}

/**
 * Asks the remote itself. What this copy remembers of it can be old, such as after the repository was
 * deleted and made again, and then nothing of it is visible there anymore.
 */
function ask(top: string, name: string, address: string): Remote {
  try {
    // Git may ask for a sign-in here, the same as for the push itself.
    const env = { GIT_TERMINAL_PROMPT: process.env.GIT_TERMINAL_PROMPT ?? '1' };
    const [main = ''] = git(top, ['ls-remote', '--heads', address, branch], { env }).split('\t');
    return { name, address, main };
  } catch (error) {
    throw new Problem(
      `Nothing was pushed, because ${oneLine(withoutSignIn(address))} did not say what it has. ${error instanceof Error ? withoutSignIn(error.message) : ''}`,
      `See if this works, and then push again: git ls-remote ${oneLine(withoutSignIn(name))}`,
    );
  }
}

/**
 * Is this where the project lives? That is "origin", everything on GitHub, and every other name or
 * address for the same place. Another remote, such as a copy on a disk, has no rules of its own.
 */
async function isProject(top: string, name: string, address: string): Promise<boolean> {
  if (name === 'origin') return true;
  const there = await whereIs(top, address);
  if (isGitHub(there)) return true;
  for (const one of [
    ...addressesOf(top, 'origin', 'reads'),
    ...addressesOf(top, 'origin', 'pushes'),
  ])
    if (isSame(there, await whereIs(top, one))) return true;
  return false;
}

const mainOf = (sent: readonly Sent[]) => sent.find(({ remoteName }) => remoteName === branch);

/** The main branch changes only through a proposed change. */
function protectMain(sent: readonly Sent[], name: string): void {
  const main = mainOf(sent);
  if (main && !NONE.test(main.remoteId))
    throw new Problem(
      `Nothing was pushed, because the branch ${MAIN} changes only through a proposed change that passed all checks.`,
      `Push your work as a branch of its own, with: git push ${oneLine(withoutSignIn(name))} HEAD:refs/heads/<name of your branch>. Then open a pull request for it on GitHub.`,
    );
}

/** Only the script does the first push of all, after it asked. */
function protectFirstPush(sent: readonly Sent[], remote: Remote): void {
  const main = mainOf(sent);
  if (main ? !isAgreed(main) : !remote.main)
    throw new Problem(
      `Nothing was pushed, because the branch ${MAIN} does not exist at ${oneLine(withoutSignIn(remote.address))} yet, and the first push shows the whole history.`,
      `Let the script do the first push. It shows what others will see, and asks: pnpm github${remote.name === 'origin' ? '' : '. It works with the remote "origin", so this address has to be that remote.'}`,
    );
}

/** The owner said yes to exactly this commit, and saw who wrote the commits. */
const isAgreed = ({ remoteName, localId }: Sent) =>
  remoteName === branch && process.env[FIRST_PUSH] === localId;

async function beforePush(name: string, address: string, lines: string): Promise<void> {
  const top = topOf(process.cwd());
  const all = lines
    .split('\n')
    .filter(Boolean)
    .map((line): Sent => {
      const [, localId = '', remoteName = '', remoteId = ''] = line.split(' ');
      return { localId, remoteName, remoteId };
    });
  if (!all.length) {
    console.error('Nothing new is sent, so nothing was searched.');
    return;
  }
  const project = await isProject(top, name, address);
  if (project) protectMain(all, name);
  const remote = ask(top, name, address);
  if (project) protectFirstPush(all, remote);
  const sent = all.filter(({ localId }) => !NONE.test(localId));
  if (!sent.length) return;
  const strange = sent.find(({ localId }) => !commitOf(top, localId));
  if (strange)
    throw new Problem(
      `Nothing was pushed, because ${oneLine(strange.remoteName)} is not a commit, and only commits can be searched.`,
      'Leave it out of the push.',
    );
  const known = remote.main && commitOf(top, remote.main);
  const verdict = judge(
    top,
    sent.map(({ remoteName, localId }) => ({ name: remoteName, id: localId })),
    readNames(top),
    known,
  );
  const findings = [...(sent.some(isAgreed) ? [] : verdict.writers), ...verdict.findings];
  if (!findings.length) {
    console.error(summary(verdict));
    return;
  }
  const next = nextFor(findings);
  if (remote.main && !known)
    next.unshift(
      `Run: git fetch ${oneLine(withoutSignIn(name))}. The main branch there has commits that are not here, and what they show already is no finding. Push again, and go on here only if this stays.`,
    );
  if (!project)
    next.push(
      'This remote is not the project on GitHub. If only you can see it, you can decide to pass by the search, with: git push --no-verify.',
    );
  console.error(`Nothing was pushed, because ${wereFound(findings)}\n${asNext(next)}`);
  process.exitCode = 1;
}

const [remote = '', address = ''] = process.argv.slice(2);
try {
  await beforePush(remote, address, readFileSync(0, 'utf8'));
} catch (error) {
  explain(error);
}
