// Git starts this before each push, with the remote as arguments and one line for each branch:
// <local name> <local id> <remote name> <remote id>. An exit code other than 0 stops the push.
import { readFileSync } from 'node:fs';
import { oneLine, Problem } from '../../src/messages/index.ts';
import { commitOf, git, MAIN, topOf, withoutSignIn } from './git.ts';
import { asLine, commitsOf, peopleOf } from './history.ts';
import { FIRST_PUSH } from './hook.ts';
import { look, readNames, type Name } from './private-things.ts';
import {
  explain,
  listOf,
  peopleOnList,
  privateThings,
  searchHistory,
  summary,
  WHAT_TO_DO,
  type Finding,
} from './search.ts';

const NONE = /^0+$/;
const branch = `refs/heads/${MAIN}`;

interface Sent {
  localId: string;
  remoteName: string;
  remoteId: string;
}

const deleted = ({ localId }: Sent) => NONE.test(localId);

/** Only looks at the remote when nothing here says that its main branch exists. */
const mainExists = (top: string, remote: string, address: string) =>
  commitOf(top, `refs/remotes/${remote}/${MAIN}`) !== '' ||
  git(top, ['ls-remote', '--heads', address, branch]) !== '';

/** The main branch changes only through a proposed change, except for the first push of all. */
function protectMain(top: string, sent: readonly Sent[], remote: string, address: string): void {
  const main = sent.find(({ remoteName }) => remoteName === branch);
  if (main && !NONE.test(main.remoteId))
    throw new Problem(
      `Nothing was pushed, because the branch ${MAIN} changes only through a proposed change that passed all checks.`,
      `Push your work as a branch of its own, with: git push ${oneLine(remote)} HEAD:refs/heads/<name of your branch>. Then open a pull request for it on GitHub.`,
    );
  if (main ? process.env[FIRST_PUSH] !== main.localId : !mainExists(top, remote, address))
    throw new Problem(
      `Nothing was pushed, because the branch ${MAIN} does not exist at ${oneLine(withoutSignIn(address))} yet, and the first push shows the whole history.`,
      'Let the script do the first push. It shows what others will see, and asks: pnpm github',
    );
}

/** A tag has a message of its own, and can point at another tag. */
function textsOfTags(top: string, id: string): string[] {
  if (git(top, ['cat-file', '-t', id]) !== 'tag') return [];
  const text = git(top, ['cat-file', 'tag', id]);
  const next = /^object (\w+)$/m.exec(text)?.[1] ?? '';
  return [text.slice(text.indexOf('\n\n')), ...textsOfTags(top, next)];
}

/** Names of branches and tags, their messages, and names from the list that the remote does not show yet. */
function aroundTheCommits(
  top: string,
  sent: readonly Sent[],
  remote: string,
  names: readonly Name[],
): Finding[] {
  const findings: Finding[] = [];
  const add = (where: string, text: string) => {
    for (const { what } of look(text, names)) findings.push({ what, where, more: 0 });
  };
  for (const { localId, remoteName } of sent) {
    const short = remoteName.replace(/^refs\/(?:heads|tags)\//, '');
    add(`the name ${short}`, short);
    for (const text of textsOfTags(top, localId)) add(`the message of the tag ${short}`, text);
  }
  if (process.env[FIRST_PUSH] !== undefined) return findings;
  // A push to an address and not to a remote with a name: any remote can have shown it.
  const known = [remote === address ? '--remotes' : `--remotes=${remote}`];
  const visible = new Set(peopleOf(commitsOf(top, known)).map(asLine));
  const people = peopleOf(
    commitsOf(top, [...sent.map(({ localId }) => localId), '--not', ...known]),
  );
  for (const person of peopleOnList(people, names))
    if (!visible.has(asLine(person)))
      findings.push({
        what: `${asLine(person)} is on your list, and nobody can see it there yet`,
        where: 'who wrote the commits',
        more: person.commits - 1,
      });
  return findings;
}

function beforePush(remote: string, address: string, lines: string): void {
  const top = topOf(process.cwd());
  const all = lines
    .split('\n')
    .filter(Boolean)
    .map((line): Sent => {
      const [, localId = '', remoteName = '', remoteId = ''] = line.split(' ');
      return { localId, remoteName, remoteId };
    });
  protectMain(top, all, remote, address);
  const sent = all.filter((one) => !deleted(one));
  if (!sent.length) return;
  const strange = sent.find(({ localId }) => !commitOf(top, localId));
  if (strange)
    throw new Problem(
      `Nothing was pushed, because ${oneLine(strange.remoteName)} is not a commit, and only commits can be searched.`,
      'Leave it out of the push.',
    );
  const names = readNames(top);
  const result = searchHistory(
    top,
    sent.map(({ localId }) => localId),
    names,
  );
  const findings = [...aroundTheCommits(top, sent, remote, names), ...result.findings];
  if (!findings.length) {
    console.error(summary(result));
    return;
  }
  console.error(
    `Nothing was pushed, because ${privateThings(findings)}:\n${listOf(findings)}\nNext: ${WHAT_TO_DO}`,
  );
  process.exitCode = 1;
}

const [remote = '', address = ''] = process.argv.slice(2);
try {
  beforePush(remote, address, readFileSync(0, 'utf8'));
} catch (error) {
  explain(error);
}
