// If the copy of a run may be deleted. Only a plain copy may, and this file says what that is.
//
// A session can do anything in there, and nobody can list the ways in which work can hide. So this does not
// search for work. It knows what a plain copy is made of: one repository, nothing in progress in it, files that
// are unchanged or ignored, and commits that the person has. Whatever is not on this list keeps the copy, also
// when nobody would miss it. A person can always delete the folder by hand.
import { existsSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { Problem } from '../messages/index.js';
import { bringContents } from './brought.js';
import type { Copy } from './copy.js';
import { git, lines, names, ONLY_THIS, typed } from './git.js';
import { keyOf } from './passed-on.js';

/**
 * For each question to the copy. When its repository is gone, Git would otherwise take one from a folder above,
 * and answer for that. And a session can have written another folder into the settings.
 */
const HERE = ['--git-dir=.git', '--work-tree=.'];

/**
 * What the folder .git has when nothing is in progress. Found by trying, see docs/FACTS.md. Two of them come from
 * the person: `lfs` from a project with Git LFS, and its contents are brought back. `shallow` from a repository
 * that has only its newest commits.
 */
const ORDINARY = new Set([
  ...['HEAD', 'branches', 'config', 'description', 'hooks', 'index', 'info', 'lfs', 'logs'],
  ...['objects', 'packed-refs', 'refs', 'shallow'],
  // Notes of the last commit, merge or rebase, which stay when it is finished.
  ...['AUTO_MERGE', 'COMMIT_EDITMSG', 'ORIG_HEAD', 'REBASE_HEAD'],
]);

/**
 * Looks at the whole disk of the copy once, also at what Git ignores. Git says nothing about some files that are
 * not committed, such as those that it was told to overlook. So each file has to be one that Git calls unchanged
 * or ignored. No link is followed, and nobody looks into another repository.
 */
async function lookInto(folder: string): Promise<{ others: string[]; files: string[] }> {
  const ask = async (...args: string[]) => names(await git(folder, [...HERE, ...args]));
  const all = ['--untracked-files=all', '--ignored=matching', '--ignore-submodules=dirty'];
  const status = await ask('status', '--porcelain', '-z', '--no-renames', ...all);
  const ignored = new Set(['.git']);
  const files = new Set<string>();
  for (const line of status) {
    const name = line.slice(3);
    if (line.startsWith('!! ')) ignored.add(keyOf(name.replace(/\/$/, '')));
    else files.add(name);
  }
  // An ordinary file has the letter H there, and one that Git overlooks has another one.
  const known = (await ask('ls-files', '-v', '-z')).filter((line) => line.startsWith('H '));
  const unchanged = new Set(known.map((line) => keyOf(line.slice(2))));

  const others: string[] = [];
  const look = (path: string, isIgnored: boolean) => {
    const entries = readdirSync(join(folder, path), { withFileTypes: true });
    const has = (name: string) => entries.some((entry) => entry.name === name);
    // One without files of its own has these two folders, and every other one has the name ".git".
    if (path !== '' && path !== '.git/' && (has('.git') || (has('objects') && has('refs')))) {
      others.push(path.slice(0, -1));
      return;
    }
    for (const entry of entries) {
      const name = path + entry.name;
      const mayGo = isIgnored || ignored.has(keyOf(name));
      if (entry.isDirectory()) look(`${name}/`, mayGo);
      else if (!mayGo && !unchanged.has(keyOf(name)) && (entry.isFile() || entry.isSymbolicLink()))
        files.add(name);
    }
  };
  look('', false);
  return { others, files: [...files].sort() };
}

const some = (all: readonly string[], most = 5) =>
  all.length > most
    ? `${all.slice(0, most).join(', ')} and ${all.length - most} more`
    : all.join(', ');

/** Each name with what it leads to, such as a branch with a commit. Behind a tag with a text, that comes last. */
const NAMES = ['for-each-ref', '--format=%(refname) %(objectname) %(objecttype) %(*objecttype)'];

/**
 * What is in the copy beyond a plain one, in words, and the command that gets the commits which are missing. `at` is
 * where the copy is while the program looks at it.
 */
async function beyondPlain(copy: Copy, at: string): Promise<{ what: string[]; command?: string }> {
  const { project, folder, branch, start } = copy;
  const ask = async (...args: string[]) => lines(await git(at, [...HERE, ...args]));
  // What the person has: everything that their branches lead to, and what the run began with. They can have
  // written that commit anew since, and then no branch leads to it.
  const isThere = existsSync(project);
  const args = ['rev-list', '--branches', '--ignore-missing', start, '--'];
  const theirs = new Set(isThere ? lines(await git(project, args)) : []);
  // This can take long. So it comes before every look at the copy.
  if (theirs.has(start)) await bringContents({ project, folder: at });

  const what: string[] = [];
  const { others, files } = await lookInto(at);
  if (others.length) what.push(`another repository in ${some(others)}`);
  const unknown = readdirSync(join(at, '.git')).filter((name) => !ORDINARY.has(name));
  if (unknown.length)
    what.push(
      `something that Git has not finished, or that this program does not know: ${some(unknown.map((name) => `.git/${name}`))}`,
    );
  if (files.length) what.push(`files that are not committed: ${some(files)}`);
  const inCopy = await ask(...NAMES);
  // Only the newest stash has a name. The others are in its log.
  const hasStash = inCopy.some((name) => name.startsWith('refs/stash '));
  const stashes = hasStash ? await ask('rev-list', '--walk-reflogs', 'refs/stash', '--') : [];
  if (hasStash) what.push(stashes.length > 1 ? `${stashes.length} stashes` : 'a stash');

  if (!isThere) return { what: [`your project is not in ${project} any more`, ...what] };
  // A name can also lead to a file or a folder, and Git passes over it when it is asked for commits.
  const inProject = new Set(lines(await git(project, NAMES)));
  const odd = inCopy.filter((name) => !/ commit ?$/.test(name) && !inProject.has(name));
  if (odd.length)
    what.push(
      `something that only a name of Git leads to, and no commit: ${some(odd.map((name) => name.split(' ')[0] ?? ''))}`,
    );
  if (!theirs.has(start))
    what.unshift(
      `your repository does not have the commit that the run began with, ${start.slice(0, 7)}`,
    );
  // Every name counts, such as a branch, a tag, a stash, or where a session has left a branch.
  const commits = (await ask('rev-list', '--all', '--parents', ...stashes, '--')).map((line) =>
    line.split(' '),
  );
  const missing = commits.filter(([id = '']) => !theirs.has(id));
  if (missing.length === 0) return { what };
  const ids = missing.map(([id = '']) => id);
  // Never "git log", because that takes what it prints from the settings of the person too.
  const about = await ask(
    'rev-list',
    '--no-walk=unsorted',
    '--format=%x09%s',
    ...ids.slice(0, 5),
    '--',
  );
  const titles = about.filter((line) => line.startsWith('\t')).map((line) => `"${line.slice(1)}"`);
  const more = ids.length > titles.length ? ` and ${ids.length - titles.length} more` : '';
  what.push(`commits that no branch of yours has: ${titles.join(', ')}${more}`);
  // A branch for each one that no other one leads to. Windows takes only so many letters in a command, and the
  // next "clean" names the rest.
  const inner = new Set(missing.flatMap(([, ...parents]) => parents));
  const refs = ids
    .filter((id) => !inner.has(id))
    .slice(0, 20)
    .map((id) => `${id}:refs/heads/${branch}-rest-${id.slice(0, 8)}`);
  return { what, command: `git fetch ${ONLY_THIS.join(' ')} ${typed(folder)} ${refs.join(' ')}` };
}

/**
 * Ends with a `Problem` unless this is a plain copy. It names what is there, and how a person deletes it. The copy is
 * `at` another place meanwhile, and gets its own one back before the person reads that.
 */
export async function checkPlain(copy: Copy, at: string): Promise<void> {
  const { project, folder } = copy;
  const isThere = existsSync(project);
  const byHand = `Take what you need out of the copy. When nobody needs anything there any more, delete the folder ${folder} yourself${isThere ? ', and clean up again' : ''}.`;
  let found: Awaited<ReturnType<typeof beyondPlain>>;
  try {
    found = await beyondPlain(copy, at);
  } catch (error) {
    const why = (error instanceof Error ? error.message : String(error)).replaceAll(
      basename(at),
      basename(folder),
    );
    throw new Problem(
      `Nobody can tell if the copy in ${folder} holds work that is nowhere else, so it stays: ${why}`,
      byHand,
    );
  }
  const { what, command } = found;
  if (what.length === 0) return;
  throw new Problem(
    `The copy in ${folder} stays, because it can hold work that is nowhere else: ${what.join('; ')}.`,
    [
      ...(isThere
        ? []
        : [
            'If you have renamed or moved your project, give it its old place for a moment, and clean up again.',
          ]),
      byHand,
      // The last one, so that it is clear where the command ends.
      ...(command === undefined
        ? []
        : [
            `To get the commits as branches of your own, clean up again after this command in your project: ${command}`,
          ]),
    ].join(' '),
  );
}
