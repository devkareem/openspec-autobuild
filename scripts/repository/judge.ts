// The one place that decides what is private in commits. The hook, "pnpm search:private", the check on
// GitHub and the script for the first push all ask here, so none of them can say something else.
import { oneLine, Problem } from '../../src/messages/index.ts';
import { hide, look, lookForNames, type Name } from './forms.ts';
import { git, LongProblem } from './git.ts';
import {
  asLine,
  commitsOf,
  contentsOf,
  headsOf,
  tagOf,
  versionsOf,
  type Commit,
  type Version,
} from './history.ts';
import { LIST, lookInFile } from './private-things.ts';

/** What has to change so that a finding goes away. */
export type Kind = 'commit' | 'file' | 'list' | 'author' | 'branch' | 'tag' | 'tagger';

export interface Finding {
  kind: Kind;
  what: string;
  /** The file with its line, its name, or the message of a commit. Never the private thing itself. */
  where: string;
  commit?: string;
  /** How many more places have the same. */
  more: number;
}

/** Collects findings. The same thing in the same place counts once, with the first commit. */
export class Findings {
  readonly #all = new Map<string, Finding>();

  add(kind: Kind, what: string, place: string, about: { line?: number; commit?: string } = {}) {
    const key = `${kind}\0${what}\0${place}`;
    const known = this.#all.get(key);
    if (known) known.more++;
    else
      this.#all.set(key, {
        kind,
        what,
        where: about.line === undefined ? place : `${place}, line ${about.line}`,
        more: 0,
        ...(about.commit === undefined ? {} : { commit: about.commit }),
      });
  }

  /** A file with its name. Says if its texts could be read. */
  file(
    kind: Kind,
    path: string,
    content: Buffer | undefined,
    names: readonly Name[],
    commit?: string,
  ) {
    const about = commit === undefined ? {} : { commit };
    if (path === LIST) {
      this.add('list', 'the list of private names itself', path, about);
      return true;
    }
    const shown = hide(path, names);
    for (const { what } of look(path, names))
      this.add(kind, what, `the name of the file ${shown}`, about);
    if (/(?:^|\/)private-names[^/]*$/i.test(path))
      this.add(kind, 'a list of private names itself', shown, about);
    if (!content) return true;
    const { hits, readable } = lookInFile(content, names);
    for (const { what, line } of hits)
      this.add(kind, what, shown, line === undefined ? about : { ...about, line });
    return readable;
  }

  get list(): Finding[] {
    return [...this.#all.values()];
  }
}

/** The start of an id is enough to find a commit. Its title could hold the private thing again. */
export const short = (id: string) => id.slice(0, 10);

/** Something that a push would send, with the name that it gets there. */
export interface Sent {
  name: string;
  id: string;
}

export interface Verdict {
  /** What would be new there. Each one stops a push. */
  findings: Finding[];
  /**
   * New commits by somebody on the list. They stop a push as well, except for the first one of all: there
   * the script shows everybody who wrote something, and asks.
   */
  writers: Finding[];
  /** What the main branch there shows already. A push does not send it, and cannot take it back. */
  visible: Finding[];
  commits: number;
  files: number;
  /** Names of pictures and the like. Only the texts inside of them were searched. */
  unreadable: string[];
}

/** Names of branches, and everything that a tag says. */
function aroundTheCommits(top: string, sent: readonly Sent[], names: readonly Name[]): Finding[] {
  const found = new Findings();
  for (const { name: full, id } of sent) {
    const isTag = full.startsWith('refs/tags/');
    const name = full.replace(/^refs\/(?:heads|tags)\//, '');
    const shown = hide(name, names);
    for (const { what } of look(name, names))
      found.add(
        isTag ? 'tag' : 'branch',
        what,
        `the name of the ${isTag ? 'tag' : 'branch'} ${shown}`,
      );
    for (let tag = tagOf(top, id); tag; tag = tagOf(top, tag.object)) {
      if (tag.name !== name)
        for (const { what } of look(tag.name, names))
          found.add('tag', what, `the name inside of the tag ${shown}`);
      for (const { what } of look(tag.message, names))
        found.add('tag', what, `the message of the tag ${shown}`);
      for (const what of lookForNames(asLine(tag.tagger), names))
        found.add('tagger', what, `who made the tag ${shown}`);
    }
  }
  return found.list;
}

const peopleIn = (commits: readonly Commit[]) =>
  commits.flatMap(({ id, author, committer }) =>
    [...new Set([asLine(author), asLine(committer)])].map((person) => ({ id, person })),
  );

/**
 * Searches everything that can be reached from what is sent: all commits with their messages, and every
 * version of every file. What can be reached from `known`, the main branch there, is listed for itself.
 */
export function judge(
  top: string,
  sent: readonly Sent[],
  names: readonly Name[],
  known = '',
): Verdict {
  if (git(top, ['rev-parse', '--is-shallow-repository']) === 'true')
    throw new Problem(
      'This copy of the repository has only a part of the history, so the rest cannot be searched.',
      'Get the rest with: git fetch --unshallow',
    );
  const [fresh, visible, writers] = [new Findings(), new Findings(), new Findings()];
  const there = known ? commitsOf(top, [known]) : [];
  const old = new Set(there.map(({ id }) => id));
  const place = (commit: string) => (old.has(commit) ? visible : fresh);

  const commits = commitsOf(
    top,
    sent.map(({ id }) => id),
  );
  for (const { id, message } of commits)
    for (const { what } of look(message, names))
      place(id).add('commit', what, `the message of the commit ${short(id)}`);
  for (const [id, head] of headsOf(top, commits))
    for (const { what } of look(head, names))
      place(id).add('commit', what, `the tag that was merged with the commit ${short(id)}`);
  const shown = new Set(peopleIn(there).map(({ person }) => person));
  for (const { id, person } of peopleIn(commits.filter(({ id }) => !old.has(id))))
    if (!shown.has(person))
      for (const what of lookForNames(person, names))
        writers.add('author', what, 'who wrote', { commit: short(id) });

  const versions = versionsOf(top, commits);
  const places = new Map<string, Version[]>();
  for (const version of versions)
    if (version.content)
      places.set(version.content, [...(places.get(version.content) ?? []), version]);
    else
      place(version.commit).file('commit', version.path, undefined, names, short(version.commit));
  const unreadable = new Set<string>();
  for (const [id, content] of contentsOf(top, places.keys()))
    for (const { path, commit } of places.get(id) ?? [])
      if (!place(commit).file('commit', path, content, names, short(commit)))
        unreadable.add(hide(path, names));
  return {
    findings: [...aroundTheCommits(top, sent, names), ...fresh.list],
    writers: writers.list.map(({ commit = '', ...one }) => ({
      ...one,
      where: `who wrote the commit ${commit}`,
    })),
    visible: visible.list,
    commits: commits.length,
    files: new Set(versions.map(({ path }) => path)).size,
    unreadable: [...unreadable],
  };
}

export const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

const TOGETHER =
  'make one new commit out of all commits of your branch, with: pnpm one-commit "What you changed"';

const ADVICE: Record<Kind, string> = {
  file: 'Remove it from the files before you commit them.',
  commit: `Remove it from your files, and ${TOGETHER}. A new commit alone does not help, because the old ones are sent along.`,
  list: `Take the list out of Git. It stays on your computer, where the search needs it: git rm --cached ${LIST}. If it is in a commit already, ${TOGETHER}.`,
  author: `Choose what your commits show, with: git config user.name "<name>" and git config user.email "<address>". Then ${TOGETHER}.`,
  branch:
    'Give the branch another name there, with: git push <remote> HEAD:refs/heads/<another name>.',
  tag: 'Delete the tag, with: git tag -d <its name>. Then make it again in other words.',
  tagger:
    'Choose what your tags show, with: git config user.name "<name>" and git config user.email "<address>". Then delete the tag, with: git tag -d <its name>, and make it again.',
};

/** What to do next, for each kind of finding once. */
export const nextFor = (findings: readonly Finding[]): string[] =>
  [...new Set(findings.map(({ kind }) => kind))].map((kind) => ADVICE[kind]);

export const STAYS =
  'Nobody can take back what is in the main branch there. If it is a key, make a new one and turn the old one off.';

/** One step behind "Next:", or several below it. */
export const asNext = (steps: readonly string[]) =>
  steps.length === 1
    ? `Next: ${steps.join('')}`
    : `Next:\n${steps.map((step) => `  - ${step}`).join('\n')}`;

/** The findings, one on each line. No line repeats a private thing, so it can be pasted somewhere. */
export function listOf(findings: readonly Finding[]): string {
  const shown = findings
    .slice(0, 40)
    .map(({ what, where, commit, more }) =>
      [
        `  ${oneLine(where)}: ${what}`,
        ...(commit === undefined ? [] : [`since the commit ${commit}`]),
        ...(more ? [`and ${plural(more, 'more place')}`] : []),
      ].join(', '),
    );
  if (findings.length > 40) shown.push(`  and ${findings.length - 40} more`);
  return shown.join('\n');
}

export const wereFound = (findings: readonly Finding[]) =>
  `${plural(findings.length, 'private thing')} ${findings.length === 1 ? 'was' : 'were'} found:\n${listOf(findings)}`;

export function summary({ visible, commits, files, unreadable }: Verdict): string {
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

/** Shows a problem the way the program does it. */
export function explain(error: unknown): void {
  const { message, next } =
    error instanceof Problem
      ? error
      : {
          message: `Something went wrong that this script did not expect: ${error instanceof Error ? error.message : String(error)}`,
          next: 'Try again. If it stays, report it with this message and what you did.',
        };
  const lines = error instanceof LongProblem ? error.lines : [];
  console.error([oneLine(message), ...lines, `Next: ${oneLine(next)}`].join('\n'));
  process.exitCode = 1;
}
