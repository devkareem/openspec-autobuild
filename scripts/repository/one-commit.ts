// Makes one new commit out of all commits of this branch that the main branch does not have:
//
//   pnpm one-commit "What you changed"
//
// So something private that was in one of them is gone from what a push sends. The new commit has the files
// as they are now, and shows the name that is set now. Nothing is lost: the old commits stay on this
// computer. The branch moves only at the end, and all at once.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { oneLine, Problem } from '../../src/messages/index.ts';
import { commitOf, git, LongProblem, MAIN, topOf } from './git.ts';
import { explain, plural, short } from './judge.ts';
import { LIST } from './private-things.ts';

const PUBLISHED = `refs/remotes/origin/${MAIN}`;

/** Stops when something is not finished, before anything is changed. */
function checkFinished(top: string): void {
  const open = git(top, ['ls-files', '--unmerged', '-z']).split('\0').filter(Boolean);
  const files = [...new Set(open.map((line) => line.split('\t')[1] ?? ''))];
  if (files.length || commitOf(top, 'MERGE_HEAD'))
    throw new Problem(
      `Git waits for you here: ${files.length ? `a conflict in ${files.map(oneLine).join(', ')}` : 'a merge without its commit'}.`,
      'Finish it, or take it back. "git status" says how. Then try again.',
    );
  // Somebody can have added a file with its conflict. Git does not wait then, and only the marks are left.
  if (!commitOf(top, 'HEAD')) return;
  const changed = ['diff', '--name-only', '--diff-filter=d', '--no-ext-diff', '-z', '-G^<<<<<<< '];
  const marked = git(top, [...changed, 'HEAD'])
    .split('\0')
    .filter((path) => path && /^<{7} /m.test(readFileSync(join(top, path), 'utf8')));
  if (marked.length)
    throw new LongProblem(
      'The marks of a conflict are in these files:',
      marked.map((path) => `  ${oneLine(path)}`),
      'Look for lines that begin with <<<<<<<, ======= or >>>>>>>, keep what is right, and take them out. If they belong there, such as in a guide, make an ordinary commit first, with: git add --all, and then: git commit -m "What you changed". Then try again.',
    );
}

function oneCommit(top: string, words: readonly string[]): string {
  const [message = '', ...more] = words;
  if (!message.trim() || more.length)
    throw new Problem(
      'The new commit needs a text.',
      'Write it behind the command, in quotes: pnpm one-commit "What you changed"',
    );
  // First, because Git is on no branch in the middle of a rebase.
  checkFinished(top);
  const branch = git(top, ['symbolic-ref', '--quiet', '--short', 'HEAD'], { allow: [1] });
  if (!branch)
    throw new Problem('You are not on a branch.', 'Go to the one that you want to change first.');
  const [old, published] = [commitOf(top, 'HEAD'), commitOf(top, PUBLISHED)];
  const base = git(top, ['merge-base', PUBLISHED, 'HEAD'], { allow: [1, 128] });
  if (published && !base)
    throw new Problem(
      `This branch has nothing in common with the main branch at "origin", so nobody can say what is new in it.`,
      `Make a new branch from there, with: git switch -c <another name> origin/${MAIN}. Then bring your files over.`,
    );
  git(top, ['add', '--all']);
  // Somebody can have added the list of private names with force. It never belongs into a commit.
  git(top, ['rm', '--quiet', '--cached', '--ignore-unmatch', '--', LIST]);
  const tree = git(top, ['write-tree']);
  // The same files as there. Then the branch goes back to that commit, and an empty one helps nobody.
  const isNew = !base || tree !== git(top, ['rev-parse', `${base}^{tree}`]);
  const commit = isNew
    ? git(top, ['commit-tree', tree, '-m', message, ...(base ? ['-p', base] : [])])
    : base;
  git(top, ['reset', '--quiet', '--soft', commit]);

  const files = git(top, [
    ...['diff-tree', '-r', '--root', '--no-commit-id', '--name-status', '--no-renames', commit],
  ])
    .split('\n')
    .filter(Boolean)
    .map((line) => `  ${oneLine(line.replace('\t', ' '))}`);
  const lines = isNew
    ? [
        `The branch ${oneLine(branch)} has one new commit now, ${short(commit)}, with ${plural(files.length, 'file')}:`,
        ...files.slice(0, 40),
        ...(files.length > 40 ? [`  and ${files.length - 40} more`] : []),
      ]
    : [
        `The branch ${oneLine(branch)} has nothing that the main branch does not have, so no commit was made.`,
      ];
  if (old && old !== commit)
    lines.push(
      `The old commits are only on this computer. This gives them a name again: git branch before ${short(old)}`,
    );
  const sent = commitOf(top, `refs/remotes/origin/${branch}`);
  if (sent && sent !== base)
    lines.push(
      'This branch was pushed before. Push it with: git push --force-with-lease. If a key was in it, turn that key off first.',
    );
  if (isNew) lines.push('Search once more before you push: pnpm search:private');
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  try {
    console.log(oneCommit(topOf(process.cwd()), process.argv.slice(2)));
  } catch (error) {
    explain(error);
  }
