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
import { commitOf, git, topOf } from './git.ts';
import {
  asLine,
  commitsOf,
  contentsOf,
  peopleOf,
  versionsOf,
  type Person,
  type Version,
} from './history.ts';
import { look, lookInFile, readNames, type Name } from './private-things.ts';

export interface Finding {
  what: string;
  /** The file with its line, its name, or the message of a commit. */
  where: string;
  commit?: string;
  /** How many more places have the same. */
  more: number;
}

export interface Result {
  findings: Finding[];
  commits: number;
  files: number;
  /** Pictures and the like. Only the texts inside of them were searched. */
  unreadable: string[];
}

export const WHAT_TO_DO =
  'Take it out of the commits, because a new commit does not remove it from the old ones. CONTRIBUTING.md says how, under "When the search finds something".';

/** Collects findings. The same thing in the same file counts once, with the first place. */
class Collection {
  readonly #all = new Map<string, Finding>();
  readonly #unreadable = new Set<string>();

  add(what: string, place: string, { line, commit }: { line?: number; commit?: string } = {}) {
    const key = `${what}\0${place}`;
    const known = this.#all.get(key);
    if (known) known.more++;
    else
      this.#all.set(key, {
        what,
        where: line === undefined ? place : `${place}, line ${line}`,
        more: 0,
        ...(commit === undefined ? {} : { commit }),
      });
  }

  file(path: string, content: Buffer, names: readonly Name[], commit?: string) {
    const about = commit === undefined ? {} : { commit };
    const { hits, readable } = lookInFile(content, names);
    for (const { what, line } of hits)
      this.add(what, path, line === undefined ? about : { ...about, line });
    if (!readable) this.#unreadable.add(path);
  }

  path(path: string, names: readonly Name[], commit?: string) {
    const about = commit === undefined ? {} : { commit };
    for (const { what } of look(path, names)) this.add(what, `the name of the file ${path}`, about);
    if (/(?:^|\/)private-names[^/]*$/i.test(path))
      this.add('a list of private names itself', path, about);
  }

  result(commits: number, files: number): Result {
    return {
      findings: [...this.#all.values()],
      commits,
      files,
      unreadable: [...this.#unreadable],
    };
  }
}

/** Searches all commits that can be reached from the revisions, with every version of every file. */
export function searchHistory(
  folder: string,
  revisions: readonly string[],
  names: readonly Name[],
): Result {
  if (git(folder, ['rev-parse', '--is-shallow-repository']) === 'true')
    throw new Problem(
      'This copy of the repository has only a part of the history, so the rest cannot be searched.',
      'Get the rest with: git fetch --unshallow',
    );
  const found = new Collection();
  const commits = commitsOf(folder, revisions);
  const called = new Map(
    commits.map(({ id, message }) => [
      id,
      `${id.slice(0, 10)} "${message.split('\n', 1)[0] ?? ''}"`,
    ]),
  );
  for (const { id, message } of commits)
    for (const { what } of look(message, names))
      found.add(what, `the message of the commit ${id.slice(0, 10)}`);
  const versions = versionsOf(folder, commits);
  const places = new Map<string, Version[]>();
  for (const version of versions)
    places.set(version.content, [...(places.get(version.content) ?? []), version]);
  for (const { path, commit } of versions) found.path(path, names, called.get(commit));
  for (const [id, content] of contentsOf(folder, places.keys()))
    for (const { path, commit } of places.get(id) ?? [])
      found.file(path, content, names, called.get(commit));
  return found.result(commits.length, new Set(versions.map(({ path }) => path)).size);
}

/** Searches files as they are now. A link counts with the path that it holds. */
function searchFiles(top: string, paths: readonly string[], names: readonly Name[]): Result {
  const found = new Collection();
  let files = 0;
  for (const path of paths) {
    const about = lstatSync(join(top, path), { throwIfNoEntry: false });
    if (!about || about.isDirectory()) continue;
    const link = about.isSymbolicLink();
    if (!link && !about.isFile()) continue;
    files++;
    found.path(path, names);
    found.file(
      path,
      link ? Buffer.from(readlinkSync(join(top, path))) : readFileSync(join(top, path)),
      names,
    );
  }
  return found.result(0, files);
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

/** The history up to now, and all files with what is not committed yet, except ignored ones. */
function searchAll(top: string, names: readonly Name[]): Result {
  const paths = git(top, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  const now = searchFiles(top, [...new Set(paths.split('\0').filter(Boolean))], names);
  const past = commitOf(top, 'HEAD')
    ? searchHistory(top, ['HEAD'], names)
    : { findings: [], commits: 0, files: 0, unreadable: [] };
  const known = new Set(past.findings.map(({ what, where }) => `${what}\0${where}`));
  return {
    findings: [
      ...past.findings,
      ...now.findings.filter(({ what, where }) => !known.has(`${what}\0${where}`)),
    ],
    commits: past.commits,
    files: Math.max(now.files, past.files),
    unreadable: [...new Set([...past.unreadable, ...now.unreadable])],
  };
}

export const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

/** Those who wrote commits and are on the list, by their name or their mail address. */
export const peopleOnList = <P extends Person>(people: readonly P[], names: readonly Name[]): P[] =>
  people.filter((person) => names.some(({ form }) => asLine(person).search(form) !== -1));

/** The findings, one on each line. No line repeats the private thing, except in the name of a file. */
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

export function summary({ commits, files, unreadable }: Result): string {
  const lines = [
    `Nothing private was found in ${plural(commits, 'commit')} and ${plural(files, 'file')}.`,
  ];
  if (unreadable.length)
    lines.push(
      `Nobody can search what a picture shows. Look at ${unreadable.length === 1 ? 'this file' : 'these files'} yourself: ${unreadable.slice(0, 20).map(oneLine).join(', ')}${unreadable.length > 20 ? `, and ${unreadable.length - 20} more` : ''}`,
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
    show(
      searchFolder(values.folder),
      'Do not pass these files on. On GitHub they are not kept as a download then, and the log of the check still shows what failed.',
    );
    return;
  }
  const top = topOf(process.cwd());
  const names = values.general ? [] : readNames(top);
  const result = searchAll(top, names);
  const committed = result.findings.some(
    ({ commit, where }) => commit ?? where.startsWith('the message'),
  );
  show(result, committed ? WHAT_TO_DO : 'Remove it from the files before you commit them.');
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

function show(result: Result, next: string): void {
  if (!result.findings.length) {
    console.log(summary(result));
    return;
  }
  console.error(`${privateThings(result.findings)}:\n${listOf(result.findings)}\nNext: ${next}`);
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  try {
    main(process.argv.slice(2));
  } catch (error) {
    explain(error);
  }
