// Looks for private things in everything that a push would send.
//
//   pnpm search:private                     the whole history, and the files as they are now
//   pnpm search:private --general           the same without the list of private names, as on GitHub
//   pnpm search:private --folder <folder>   only the files in a folder, without the list
import { lstatSync, readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { oneLine, Problem } from '../../src/messages/index.ts';
import { commitOf, git, MAIN, topOf } from './git.ts';
import {
  asLine,
  commitsOf,
  contentsOf,
  headsOf,
  peopleOf,
  versionsOf,
  type Commit,
  type Person,
  type Version,
} from './history.ts';
import { hide, look, lookForNames, lookInFile, readNames, type Name } from './private-things.ts';

/** What has to change so that a finding goes away. */
export type Kind = 'commit' | 'file' | 'author' | 'branch' | 'tag' | 'tagger';

export interface Finding {
  kind: Kind;
  what: string;
  /** The file with its line, its name, or the message of a commit. Never the private thing itself. */
  where: string;
  commit?: string;
  /** How many more places have the same. */
  more: number;
}

export interface Result {
  findings: Finding[];
  /** What the main branch at the remote has already. A push does not send it, and cannot undo it. */
  visible: Finding[];
  commits: number;
  files: number;
  /** Pictures and the like. Only the texts inside of them were searched. */
  unreadable: string[];
}

/** The result for a history, with its commits: those that are new, and those that are there already. */
export interface HistoryResult extends Result {
  fresh: Commit[];
  there: Commit[];
}

const GUIDE = 'CONTRIBUTING.md says how, under "When the search finds something".';

const ADVICE: Record<Kind, string> = {
  file: 'Remove it from the files before you commit them.',
  commit: 'Take it out of the commits, because a new commit does not remove it from the old ones.',
  author:
    'Choose what your commits show, with: git config user.name "<name>" and git config user.email "<address>". Then make the commits anew.',
  branch:
    'Give the branch another name there, with: git push <remote> HEAD:refs/heads/<another name>.',
  tag: 'Delete the tag, with: git tag -d <its name>. Then make it again in other words.',
  tagger:
    'Choose what your tags show, with: git config user.name "<name>" and git config user.email "<address>". Then delete the tag, with: git tag -d <its name>, and make it again.',
};

/** What to do next, for each kind of finding once. The guide has more about commits. */
export function nextFor(findings: readonly Finding[]): string[] {
  const kinds = [...new Set(findings.map(({ kind }) => kind))];
  const last = kinds.findLast((kind) => kind === 'commit' || kind === 'author');
  return kinds.map((kind) => (kind === last ? `${ADVICE[kind]} ${GUIDE}` : ADVICE[kind]));
}

/** One step behind "Next:", or several below it. */
export const asNext = (steps: readonly string[]) =>
  steps.length === 1
    ? `Next: ${steps.join('')}`
    : `Next:\n${steps.map((step) => `  - ${step}`).join('\n')}`;

export const STAYS =
  'Nobody can take back what is in the main branch there. If it is a key, make a new one and turn the old one off.';

/** Collects findings. The same thing in the same file counts once, with the first place. */
class Collection {
  readonly #all = new Map<string, Finding>();
  readonly #kind: Kind;
  readonly #names: readonly Name[];

  constructor(kind: Kind, names: readonly Name[]) {
    this.#kind = kind;
    this.#names = names;
  }

  add(what: string, place: string, { line, commit }: { line?: number; commit?: string } = {}) {
    const key = `${what}\0${place}`;
    const known = this.#all.get(key);
    if (known) known.more++;
    else
      this.#all.set(key, {
        kind: this.#kind,
        what,
        where: line === undefined ? place : `${place}, line ${line}`,
        more: 0,
        ...(commit === undefined ? {} : { commit }),
      });
  }

  /** Says if the texts of the file could be read. */
  file(path: string, content: Buffer, commit?: string): boolean {
    const about = commit === undefined ? {} : { commit };
    const { hits, readable } = lookInFile(content, this.#names);
    for (const { what, line } of hits)
      this.add(what, hide(path, this.#names), line === undefined ? about : { ...about, line });
    return readable;
  }

  path(path: string, commit?: string) {
    const about = commit === undefined ? {} : { commit };
    const shown = hide(path, this.#names);
    for (const { what } of look(path, this.#names))
      this.add(what, `the name of the file ${shown}`, about);
    if (/(?:^|\/)private-names[^/]*$/i.test(path))
      this.add('a list of private names itself', shown, about);
  }

  get findings(): Finding[] {
    return [...this.#all.values()];
  }
}

/** The start of an id is enough to find a commit. Its title could hold the private thing again. */
export const short = (id: string) => id.slice(0, 10);

/**
 * Searches all commits that can be reached from the revisions, with every version of every file.
 * What can be reached from `known` is at the remote already, so it is listed for itself.
 */
export function searchHistory(
  folder: string,
  revisions: readonly string[],
  names: readonly Name[],
  known = '',
): HistoryResult {
  if (git(folder, ['rev-parse', '--is-shallow-repository']) === 'true')
    throw new Problem(
      'This copy of the repository has only a part of the history, so the rest cannot be searched.',
      'Get the rest with: git fetch --unshallow',
    );
  const [fresh, visible] = [new Collection('commit', names), new Collection('commit', names)];
  const there = known ? commitsOf(folder, [known]) : [];
  const old = new Set(there.map(({ id }) => id));
  const found = (commit: string) => (old.has(commit) ? visible : fresh);

  const commits = commitsOf(folder, revisions);
  for (const { id, message } of commits)
    for (const { what } of look(message, names))
      found(id).add(what, `the message of the commit ${short(id)}`);
  for (const [id, head] of headsOf(folder, commits))
    for (const { what } of look(head, names))
      found(id).add(what, `the tag that was merged with the commit ${short(id)}`);

  const versions = versionsOf(folder, commits);
  const places = new Map<string, Version[]>();
  for (const version of versions) {
    found(version.commit).path(version.path, short(version.commit));
    if (version.content)
      places.set(version.content, [...(places.get(version.content) ?? []), version]);
  }
  const unreadable = new Set<string>();
  for (const [id, content] of contentsOf(folder, places.keys()))
    for (const { path, commit } of places.get(id) ?? [])
      if (!found(commit).file(path, content, short(commit))) unreadable.add(hide(path, names));
  return {
    fresh: commits.filter(({ id }) => !old.has(id)),
    there,
    findings: fresh.findings,
    visible: visible.findings,
    commits: commits.length,
    files: new Set(versions.map(({ path }) => path)).size,
    unreadable: [...unreadable],
  };
}

/** Searches files as they are now. A link counts with the path that it holds. */
function searchFiles(top: string, paths: readonly string[], names: readonly Name[]): Result {
  const found = new Collection('file', names);
  const unreadable = new Set<string>();
  let files = 0;
  for (const path of paths) {
    const about = lstatSync(join(top, path), { throwIfNoEntry: false });
    if (!about) continue;
    found.path(path);
    const link = about.isSymbolicLink();
    if (!link && !about.isFile()) continue;
    files++;
    const content = link
      ? Buffer.from(readlinkSync(join(top, path)))
      : readFileSync(join(top, path));
    if (!found.file(path, content)) unreadable.add(hide(path, names));
  }
  return {
    findings: found.findings,
    visible: [],
    commits: 0,
    files,
    unreadable: [...unreadable],
  };
}

export function searchFolder(folder: string): Result {
  if (!lstatSync(folder, { throwIfNoEntry: false })?.isDirectory())
    throw new Problem(
      `There is no folder ${folder}, so nothing was searched.`,
      'Look at its name.',
    );
  const entries = readdirSync(folder, { recursive: true, withFileTypes: true });
  const paths = entries
    .filter((entry) => !entry.isDirectory())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).replaceAll('\\', '/'));
  return searchFiles(folder, paths, []);
}

/** The main branch of the project, as this copy saw it last. */
const PUBLISHED = `refs/remotes/origin/${MAIN}`;

/**
 * The history up to now, and all files with what is not committed yet, except ignored ones.
 * On a branch, only what is new in it is a finding. On the main branch itself, everything is.
 */
function searchAll(top: string, names: readonly Name[]): Result {
  const paths = git(top, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  const now = searchFiles(top, [...new Set(paths.split('\0').filter(Boolean))], names);
  const [head, published] = [commitOf(top, 'HEAD'), commitOf(top, PUBLISHED)];
  if (!head) return now;
  const inside = published && git(top, ['merge-base', head, published], { allow: [1] }) === head;
  const past = searchHistory(top, [head], names, inside ? '' : published);
  const known = new Set(
    [...past.findings, ...past.visible].map(({ what, where }) => `${what}\0${where}`),
  );
  return {
    findings: [
      ...past.findings,
      ...now.findings.filter(({ what, where }) => !known.has(`${what}\0${where}`)),
    ],
    visible: past.visible,
    commits: past.commits,
    files: Math.max(now.files, past.files),
    unreadable: [...new Set([...past.unreadable, ...now.unreadable])],
  };
}

export const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

/** Those who wrote commits and are on the list, by their name or their mail address. */
export const peopleOnList = <P extends Person>(people: readonly P[], names: readonly Name[]): P[] =>
  people.filter((person) => lookForNames(asLine(person), names).length);

/** The findings, one on each line. No line repeats a private thing, so it can be pasted somewhere. */
export function listOf(findings: readonly Finding[]): string {
  const shown = findings
    .slice(0, 40)
    .map(({ what, where, commit, more }) =>
      [
        `  ${oneLine(where)}: ${what}`,
        ...(commit === undefined ? [] : [`since the commit ${oneLine(commit)}`]),
        ...(more ? [`and ${plural(more, 'more place')}`] : []),
      ].join(', '),
    );
  if (findings.length > 40) shown.push(`  and ${findings.length - 40} more`);
  return shown.join('\n');
}

export function summary({ visible, commits, files, unreadable }: Result): string {
  const lines = [
    `Nothing ${visible.length ? 'new that is ' : ''}private was found in ${plural(commits, 'commit')} and ${plural(files, 'file')}.`,
  ];
  if (visible.length)
    lines.push(
      `${plural(visible.length, 'private thing')} ${visible.length === 1 ? 'is' : 'are'} in the main branch there already. This is not sent again:`,
      listOf(visible),
      STAYS,
    );
  if (unreadable.length)
    lines.push(
      `The search cannot read all of ${unreadable.length === 1 ? 'this file' : 'these files'}, such as what a picture shows. Look at ${unreadable.length === 1 ? 'it' : 'them'} yourself: ${unreadable.slice(0, 20).map(oneLine).join(', ')}${unreadable.length > 20 ? `, and ${unreadable.length - 20} more` : ''}`,
    );
  return lines.join('\n');
}

export function privateThings(findings: readonly Finding[]): string {
  return `${plural(findings.length, 'private thing')} ${findings.length === 1 ? 'was' : 'were'} found`;
}

/** Shows a problem the way the program does it. */
export function explain(error: unknown): void {
  const { message, next } =
    error instanceof Problem
      ? error
      : {
          message: `Something went wrong that this script did not expect: ${error instanceof Error ? error.message : String(error)}`,
          next: 'Try again. If it stays, report it with this message and what you did.',
        };
  console.error(`${oneLine(message)}\nNext: ${oneLine(next)}`);
  process.exitCode = 1;
}

function read(args: string[]) {
  try {
    return parseArgs({
      args,
      options: { general: { type: 'boolean' }, folder: { type: 'string' } },
    }).values;
  } catch (error) {
    // Node adds advice for programmers after the first sentence.
    const [message = ''] = (error as Error).message.split('. ');
    throw new Problem(
      `${message.replace(/\.$/, '')}.`,
      'Use no option, or --general, or --folder with the name of a folder.',
    );
  }
}

function main(args: string[]): void {
  const values = read(args);
  if (values.folder !== undefined) {
    show(searchFolder(values.folder), [
      'Do not pass these files on. On GitHub they are not kept as a download then, and the log of the check still shows what failed.',
    ]);
    return;
  }
  const top = topOf(process.cwd());
  const names = values.general ? [] : readNames(top);
  const result = searchAll(top, names);
  const published = commitOf(top, PUBLISHED);
  const onMain =
    published &&
    git(top, ['merge-base', 'HEAD', published], { allow: [1] }) === commitOf(top, 'HEAD');
  // Something in the main branch at the remote cannot be taken out anymore.
  const open = onMain ? result.findings.filter(({ kind }) => kind !== 'commit') : result.findings;
  show(result, [...nextFor(open), ...(open.length < result.findings.length ? [STAYS] : [])]);
  if (values.general) {
    console.log('Private names were not searched. Only their owner has the list.');
    return;
  }
  const people = commitOf(top, 'HEAD') ? peopleOf(commitsOf(top, ['HEAD'])) : [];
  if (peopleOnList(people, names).length)
    console.log(
      'A name from your list stands in the commits as the one who wrote them. The script for GitHub shows it, and asks before the first push.',
    );
}

function show(result: Result, next: readonly string[]): void {
  if (!result.findings.length) {
    console.log(summary(result));
    return;
  }
  console.error(`${privateThings(result.findings)}:\n${listOf(result.findings)}\n${asNext(next)}`);
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  try {
    main(process.argv.slice(2));
  } catch (error) {
    explain(error);
  }
