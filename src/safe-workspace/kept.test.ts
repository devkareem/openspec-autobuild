// Everything that a session can leave in a copy so that it is no plain one any more. Nobody looks for the work in
// it, so most of them only show that the copy stays.
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  add,
  copyOf,
  finish,
  newProject,
  newRepository,
  refusal,
  stopIn,
  withSubmodule,
} from '../../test/copies.js';
import { git, newFolder, photograph, put } from '../../test/helpers.js';
import { bringBack, findCopy, type Copy } from './index.js';

/** A way of a session to leave more than a plain copy behind, and what the program says about it. */
type Left = [string, (copy: Copy) => unknown, RegExp];

const OPEN: Left[] = [
  [
    'a new file',
    ({ workIn }) => {
      put(join(workIn, 'half.txt'), 'half\n');
    },
    /: files that are not committed: half\.txt\.$/,
  ],
  [
    'a change that Git was told to overlook',
    ({ folder, workIn }) => {
      git(folder, 'update-index', '--skip-worktree', 'a.txt');
      put(join(workIn, 'a.txt'), 'changed\n');
    },
    /: files that are not committed: a\.txt\.$/,
  ],
  [
    'a file that is only in the index any more',
    ({ folder, workIn }) => {
      put(join(workIn, 'half.txt'), 'half\n');
      git(folder, 'add', '-A');
      rmSync(join(workIn, 'half.txt'));
    },
    /: files that are not committed: half\.txt\.$/,
  ],
  [
    'a file that Git looks for in another folder',
    ({ folder, workIn }) => {
      git(folder, 'config', 'core.worktree', newFolder());
      put(join(workIn, 'half.txt'), 'half\n');
    },
    /: files that are not committed: half\.txt\.$/,
  ],
  [
    'a stash',
    ({ folder, workIn }) => {
      put(join(workIn, 'a.txt'), 'later\n');
      git(folder, 'stash', 'push', '--quiet', '-m', 'later');
    },
    /: a stash; commits that no branch of yours has: .*"On autobuild-[-\d]+: later"/,
  ],
];

const COMMITS: Left[] = [
  [
    'commits',
    (copy) => {
      for (const name of ['one', 'two', 'three', 'four', 'five', 'six']) finish(copy, name);
    },
    /: commits that no branch of yours has: "six: done", "five: done", .*"two: done" and 1 more\.$/,
  ],
  [
    'a commit on another branch',
    (copy) => {
      git(copy.folder, 'checkout', '--quiet', '-b', 'try');
      finish(copy, 'add-try');
      git(copy.folder, 'checkout', '--quiet', copy.branch);
    },
    /: commits that no branch of yours has: "add-try: done"\.$/,
  ],
  [
    'a commit without a branch',
    (copy) => {
      git(copy.folder, 'checkout', '--quiet', '--detach');
      finish(copy, 'loose');
    },
    /: commits that no branch of yours has: "loose: done"\.$/,
  ],
  [
    'a commit that only a tag names',
    (copy) => {
      git(copy.folder, 'checkout', '--quiet', '--detach');
      finish(copy, 'add-tag');
      git(copy.folder, 'tag', 'v9');
      git(copy.folder, 'checkout', '--quiet', copy.branch);
    },
    /: commits that no branch of yours has: "add-tag: done"\.$/,
  ],
  [
    'a branch that is damaged, so that nobody knows its commit',
    ({ folder }) => {
      writeFileSync(join(folder, '.git/refs/heads/damaged'), '');
    },
    /^Nobody can tell if the copy in .* bad object refs\/heads\/damaged/,
  ],
];

const NAMES: Left[] = [
  [
    'a file that only a tag names',
    ({ folder, workIn }) => {
      put(join(workIn, 'notes.txt'), 'notes\n');
      git(folder, 'tag', 'notes', git(folder, 'hash-object', '-w', 'notes.txt').trim());
      rmSync(join(workIn, 'notes.txt'));
    },
    /: something that only a name of Git leads to, and no commit: refs\/tags\/notes\.$/,
  ],
  [
    'a snapshot of all files that is no commit',
    ({ folder, workIn }) => {
      put(join(workIn, 'notes.txt'), 'notes\n');
      git(folder, 'add', '-A');
      git(folder, 'update-ref', 'refs/snapshots/1', git(folder, 'write-tree').trim());
      git(folder, 'reset', '--quiet', '--hard');
    },
    /: something that only a name of Git leads to, and no commit: refs\/snapshots\/1\.$/,
  ],
];

const IN_PROGRESS: Left[] = [
  [
    'open changes that a stopped rebase has set aside',
    async (copy) => {
      for (const name of ['one', 'two']) finish(copy, name);
      await bringBack(copy);
      put(join(copy.workIn, 'a.txt'), 'open\n');
      stopIn(copy.folder, 'rebase', '--quiet', '--autostash', '--exec', 'false', 'HEAD~2');
      expect(git(copy.folder, 'status', '--porcelain')).toBe('');
    },
    /: something that Git has not finished, or that this program does not know: \.git\/rebase-merge\.$/,
  ],
  [
    'open changes that a stopped merge has set aside',
    async (copy) => {
      git(copy.folder, 'checkout', '--quiet', '-b', 'try');
      finish(copy, 'one');
      git(copy.folder, 'checkout', '--quiet', copy.branch);
      finish(copy, 'two');
      await bringBack(copy);
      git(copy.project, 'fetch', '--quiet', copy.folder, 'try:try');
      put(join(copy.workIn, 'a.txt'), 'open\n');
      stopIn(copy.folder, 'merge', '--quiet', '--autostash', '--no-commit', 'try');
      // What the merge itself has open is not the matter here.
      git(copy.folder, 'rm', '--quiet', '--cached', 'one.txt');
      rmSync(join(copy.workIn, 'one.txt'));
      expect(git(copy.folder, 'status', '--porcelain')).toBe('');
    },
    /: something that Git has not finished, .* know: \.git\/MERGE_AUTOSTASH, .*\.git\/MERGE_HEAD/,
  ],
  [
    'commits that it has only fetched from somewhere',
    ({ folder }) => {
      const other = newProject({ 'other.txt': 'other\n' });
      git(folder, 'fetch', '--quiet', other, 'HEAD');
      rmSync(other, { recursive: true });
    },
    /: something that Git has not finished, .* know: \.git\/FETCH_HEAD\.$/,
  ],
];

const REPOSITORIES: Left[] = [
  [
    'a repository of its own, in which everything is committed',
    async (copy) => {
      newRepository(join(copy.workIn, 'web'));
      finish(copy, 'add-web');
      await bringBack(copy);
      expect(git(copy.folder, 'status', '--porcelain')).toBe('');
    },
    /: another repository in web\.$/,
  ],
  [
    'a repository of its own in a folder that Git ignores',
    ({ workIn }) => {
      newRepository(join(workIn, 'trees/deep/inner'));
    },
    /: another repository in trees\/deep\/inner\.$/,
  ],
  [
    'a repository that was pushed to a folder which is gone',
    ({ workIn }) => {
      const [inner, store] = [join(workIn, 'trees/inner'), newFolder('store')];
      newRepository(inner);
      git(store, 'init', '--quiet', '--bare');
      git(inner, 'push', '--quiet', store, 'HEAD:refs/heads/main');
      git(inner, 'remote', 'add', 'origin', store);
      git(inner, 'fetch', '--quiet', 'origin');
      rmSync(store, { recursive: true });
    },
    /: another repository in trees\/inner\.$/,
  ],
  [
    'a repository without files',
    ({ folder, workIn }) => {
      git(folder, 'init', '--quiet', '--bare', join(workIn, 'trees/store'));
    },
    /: another repository in trees\/store\.$/,
  ],
  [
    'a clone with only the newest commit of a repository that is gone',
    ({ folder, workIn }) => {
      const big = join(workIn, 'trees/big');
      newRepository(big);
      const from = pathToFileURL(big).href;
      git(folder, 'clone', '--quiet', '--depth=1', from, 'trees/small');
      git(join(workIn, 'trees/small'), 'remote', 'remove', 'origin');
      rmSync(big, { recursive: true });
    },
    /: another repository in trees\/small\.$/,
  ],
  [
    'a worktree, also one with the name of an ordinary folder of Git',
    async (copy) => {
      const tree = join(copy.workIn, 'trees/hooks');
      git(copy.folder, 'worktree', 'add', '--quiet', tree, '-b', 'side');
      for (const name of ['one', 'two']) finish({ ...copy, folder: tree, workIn: tree }, name);
      git(copy.project, 'fetch', '--quiet', copy.folder, 'side:side');
      put(join(tree, 'a.txt'), 'open\n');
      stopIn(tree, 'rebase', '--quiet', '--autostash', '--exec', 'false', 'HEAD~2');
      expect(git(tree, 'status', '--porcelain')).toBe('');
      await bringBack(copy);
    },
    /: another repository in trees\/hooks; something that Git has not finished, .*: \.git\/worktrees\.$/,
  ],
  [
    'a worktree whose folder is gone',
    (copy) => {
      git(copy.folder, 'worktree', 'add', '--quiet', 'trees/try', '--detach');
      rmSync(join(copy.workIn, 'trees'), { recursive: true });
    },
    /: something that Git has not finished, .*: \.git\/worktrees\.$/,
  ],
  [
    'a repository inside of its own one',
    ({ folder }) => {
      newRepository(join(folder, '.git/hooks/shared'));
    },
    /: another repository in \.git\/hooks\/shared\.$/,
  ],
];

describe('The copy can be removed,', () => {
  it.each([...OPEN, ...COMMITS, ...NAMES, ...IN_PROGRESS, ...REPOSITORIES])(
    'but not with %s in it',
    async (_, work, why) => {
      const project = newProject({ '.gitignore': 'trees/\n' });
      const copy = await copyOf(project);
      await work(copy);
      const before = Object.keys(photograph(copy.folder));
      const { message, next } = await refusal(project);
      expect(message).toMatch(why);
      expect(next).toContain(`delete the folder ${copy.folder} yourself, and clean up again.`);
      expect(Object.keys(photograph(copy.folder))).toEqual(before);
      expect(findCopy(project)).toEqual(copy);
    },
  );

  it('but not with a submodule that was fetched, or with files in the place of one', async () => {
    const { project } = withSubmodule();
    const copy = await copyOf(project);
    // Nobody has fetched it, so this folder is empty, and Git says nothing about what somebody writes into it.
    const own = join(copy.workIn, 'libs/one/src');
    put(join(own, 'own.txt'), 'own\n');
    git(copy.folder, 'add', '-A');
    expect(git(copy.folder, 'status', '--porcelain')).toBe('');
    expect((await refusal(project)).message).toMatch(/committed: libs\/one\/src\/own\.txt\.$/);
    rmSync(own, { recursive: true });
    git(copy.folder, ...add, 'update', '--init');
    expect((await refusal(project)).message).toMatch(
      /: another repository in \.git\/modules\/libs\/one, libs\/one; .*: \.git\/modules\.$/,
    );
  });
});
