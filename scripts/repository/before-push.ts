// Git starts this before each push, with the remote as arguments and one line for each branch:
// <local name> <local id> <remote name> <remote id>. An exit code other than 0 stops the push.
import { readFileSync } from 'node:fs';
import { oneLine, Problem } from '../../src/messages/index.ts';
import { isGitHub, isSame, whereIs } from './address.ts';
import { commitOf, git, MAIN, topOf, withoutSignIn } from './git.ts';
import { asLine, tagOf, type Commit } from './history.ts';
import { FIRST_PUSH } from './hook.ts';
import { hide, look, lookForNames, readNames, type Name } from './private-things.ts';
import {
  asNext,
  explain,
  listOf,
  nextFor,
  privateThings,
  searchHistory,
  short,
  summary,
  type Finding,
  type HistoryResult,
  type Kind,
} from './search.ts';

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
  const known = [[], ['--push']].flatMap((kind) =>
    git(top, ['remote', 'get-url', ...kind, '--all', 'origin'], { allow: [2] }).split('\n'),
  );
  for (const one of new Set(known.filter(Boolean)))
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

/** Names of branches, and everything that a tag says. */
function aroundTheCommits(top: string, sent: readonly Sent[], names: readonly Name[]): Finding[] {
  const findings: Finding[] = [];
  const add = (kind: Kind, where: string, whats: readonly string[]) => {
    for (const what of whats) findings.push({ kind, what, where, more: 0 });
  };
  const all = (text: string) => look(text, names).map(({ what }) => what);
  for (const { localId, remoteName } of sent) {
    const isTag = remoteName.startsWith('refs/tags/');
    const name = remoteName.replace(/^refs\/(?:heads|tags)\//, '');
    const shown = hide(name, names);
    add(
      isTag ? 'tag' : 'branch',
      `the name of the ${isTag ? 'tag' : 'branch'} ${shown}`,
      all(name),
    );
    // Git takes only commits as a branch.
    let tag = remoteName.startsWith('refs/heads/') ? undefined : tagOf(top, localId);
    for (; tag; tag = tagOf(top, tag.object)) {
      if (tag.name !== name) add('tag', `the name inside of the tag ${shown}`, all(tag.name));
      add('tag', `the message of the tag ${shown}`, all(tag.message));
      if (tag.tagger)
        add('tagger', `who made the tag ${shown}`, lookForNames(asLine(tag.tagger), names));
    }
  }
  return findings;
}

/** Those who wrote a new commit and are on the list, unless the main branch there shows them already. */
function writers({ fresh, there }: HistoryResult, names: readonly Name[]): Finding[] {
  const peopleIn = (commits: readonly Commit[]) =>
    commits.flatMap(({ id, author, committer }) =>
      [...new Set([asLine(author), asLine(committer)])].map((person) => ({ id, person })),
    );
  const visible = new Set(peopleIn(there).map(({ person }) => person));
  const findings = new Map<string, Finding>();
  for (const { id, person } of peopleIn(fresh)) {
    if (visible.has(person)) continue;
    for (const what of lookForNames(person, names)) {
      const one = findings.get(what);
      if (one) one.more++;
      else
        findings.set(what, {
          kind: 'author',
          what,
          where: `who wrote the commit ${short(id)}`,
          more: 0,
        });
    }
  }
  return [...findings.values()];
}

async function beforePush(name: string, address: string, lines: string): Promise<void> {
  const top = topOf(process.cwd());
  const all = lines
    .split('\n')
    .filter(Boolean)
    .map((line): Sent => {
      const [, localId = '', remoteName = '', remoteId = ''] = line.split(' ');
      return { localId, remoteName, remoteId };
    });
  if (!all.length) return;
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
  const names = readNames(top);
  const ids = sent.map(({ localId }) => localId);
  const known = remote.main && commitOf(top, remote.main);
  const result = searchHistory(top, ids, names, known);
  const findings = [
    ...aroundTheCommits(top, sent, names),
    ...(sent.some(isAgreed) ? [] : writers(result, names)),
    ...result.findings,
  ];
  if (!findings.length) {
    console.error(summary(result));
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
  console.error(
    `Nothing was pushed, because ${privateThings(findings)}:\n${listOf(findings)}\n${asNext(next)}`,
  );
  process.exitCode = 1;
}

const [remote = '', address = ''] = process.argv.slice(2);
try {
  await beforePush(remote, address, readFileSync(0, 'utf8'));
} catch (error) {
  explain(error);
}
