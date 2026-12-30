// Makes one new commit out of all commits of this branch that the main branch does not have:
//
//   pnpm one-commit "What you changed"
//
// So something private that was in one of them is gone from what a push sends. The new commit has the files
// as they are now, and shows the name that is set now. Nothing is lost: the old commits stay on this
// computer. The branch moves only at the end, and all at once.
import { pathToFileURL } from 'node:url';
import { oneLine, Problem } from '../../src/messages/index.ts';
import { commitOf, git, MAIN, topOf } from './git.ts';
import { explain, plural, short } from './judge.ts';
import { LIST } from './private-things.ts';

const PUBLISHED = `refs/remotes/origin/${MAIN}`;

/** What Git itself knows about something that is not finished, or an empty text. */
function whatWaits(top: string): string {
  const open = git(top, ['ls-files', '--unmerged', '-z']).split('\0').filter(Boolean);
  const files = [...new Set(open.map((line) => line.split('\t')[1] ?? ''))];
  if (files.length) return `a conflict in ${files.map(oneLine).join(', ')}`;
  if (commitOf(top, 'MERGE_HEAD')) return 'a merge without its commit';
  // Somebody can have added a file with its conflict. The marks are still in what changed.
  const changed = commitOf(top, 'HEAD') ? git(top, ['diff', '--unified=0', 'HEAD']) : '';
  return /^\+<{7} /m.test(changed) ? 'the marks of a conflict are still in a file' : '';
}

function oneCommit(top: string, words: readonly string[]): string {
  const [message = '', ...more] = words;
  if (!message.trim() || more.length)
    throw new Problem(
      'The new commit needs a text.',
      'Write it behind the command, in quotes: pnpm one-commit "What you changed"',
    );
  const branch = git(top, ['symbolic-ref', '--quiet', '--short', 'HEAD'], { allow: [1] });
  if (!branch)
    throw new Problem('You are not on a branch.', 'Go to the one that you want to change first.');
  const waiting = whatWaits(top);
  if (waiting)
    throw new Problem(
      `Git waits for you here: ${waiting}.`,
      'Finish it, or take it back. "git status" says how. Then try again.',
    );
  const [old, published] = [commitOf(top, 'HEAD'), commitOf(top, PUBLISHED)];
  const base = published && git(top, ['merge-base', PUBLISHED, 'HEAD'], { allow: [1, 128] });
  if (published && !base)
    throw new Problem(
      `This branch has nothing in common with the main branch at "origin", so nobody can say what is new in it.`,
      `Make a new branch from there, with: git switch -c <another name> origin/${MAIN}. Then bring your files over.`,
    );
  git(top, ['add', '--all']);
  // Somebody can have added the list of private names with force. It never belongs into a commit.
  git(top, ['rm', '--quiet', '--cached', '--ignore-unmatch', '--', LIST]);
  const commit = git(top, [
    ...['commit-tree', git(top, ['write-tree']), '-m', message],
    ...(base ? ['-p', base] : []),
  ]);
  git(top, ['reset', '--quiet', '--soft', commit]);

  const files = git(top, [
    ...['diff-tree', '-r', '--root', '--no-commit-id', '--name-status', '--no-renames', commit],
  ])
    .split('\n')
    .filter(Boolean)
    .map((line) => `  ${oneLine(line.replace('\t', ' '))}`);
  const lines = [
    `The branch ${oneLine(branch)} has one new commit now, ${short(commit)}, with ${plural(files.length, 'file')}:`,
    ...files.slice(0, 40),
    ...(files.length > 40 ? [`  and ${files.length - 40} more`] : []),
  ];
  if (old)
    lines.push(
      `The old commits are only on this computer. This gives them a name again: git branch before ${short(old)}`,
    );
  const sent = commitOf(top, `refs/remotes/origin/${branch}`);
  if (sent && sent !== base)
    lines.push(
      'This branch was pushed before. Push it with: git push --force-with-lease. If a key was in it, turn that key off first.',
    );
  lines.push('Search once more before you push: pnpm search:private');
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  try {
    console.log(oneCommit(topOf(process.cwd()), process.argv.slice(2)));
  } catch (error) {
    explain(error);
  }
