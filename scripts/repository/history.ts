// Reads everything that a push would send: commits, their files, and who wrote them.
import { git, gitBytes } from './git.ts';

export interface Person {
  name: string;
  mail: string;
}

export interface Commit {
  id: string;
  author: Person;
  committer: Person;
  message: string;
}

/** A version of a file, with the first commit that has it. */
export interface Version {
  /** Empty for another repository inside of this one, which is only a name and a number here. */
  content: string;
  path: string;
  commit: string;
}

/** The commits that can be reached, the oldest first. */
export function commitsOf(folder: string, revisions: readonly string[]): Commit[] {
  const answer = git(folder, [
    ...['log', '-z', '--reverse', '--topo-order', '--no-show-signature', '--encoding=UTF-8'],
    ...['--format=%H%x00%an%x00%ae%x00%cn%x00%ce%x00%B', ...revisions, '--'],
  ]);
  const parts = answer === '' ? [] : answer.split('\0');
  return Array.from({ length: Math.floor(parts.length / 6) }, (_, index) => {
    const [id = '', name = '', mail = '', name2 = '', mail2 = '', message = ''] = parts.slice(
      index * 6,
      index * 6 + 6,
    );
    return { id, author: { name, mail }, committer: { name: name2, mail: mail2 }, message };
  });
}

/** Every version of every file of these commits, also of files that were deleted later. */
export function versionsOf(folder: string, commits: readonly Commit[]): Version[] {
  const parts = git(
    folder,
    [
      ...['diff-tree', '--stdin', '--root', '-r', '-m', '--raw', '-z'],
      ...['--no-abbrev', '--no-renames', '--no-ext-diff', '--ignore-submodules=none'],
    ],
    { input: commits.map(({ id }) => `${id}\n`).join('') },
  ).split('\0');
  const seen = new Map<string, Version>();
  let commit = '';
  for (let index = 0; index < parts.length; index++) {
    const part = (parts[index] ?? '').trimStart();
    if (!part.startsWith(':')) {
      if (part) commit = part;
      continue;
    }
    const [, mode = '', , content = '', state = ''] = part.split(' ');
    const path = parts[++index] ?? '';
    // A deleted file came earlier.
    if (state === 'D') continue;
    const key = `${content} ${path}`;
    if (!seen.has(key)) seen.set(key, { content: mode === '160000' ? '' : content, path, commit });
  }
  return [...seen.values()];
}

/** The bytes behind each id, a part at a time, so that a long history fits into the memory. */
export function* contentsOf(
  folder: string,
  ids: Iterable<string>,
  kind = 'blob',
): Generator<[id: string, content: Buffer]> {
  const all = [...new Set(ids)];
  for (let from = 0; from < all.length; from += 500) {
    const part = all.slice(from, from + 500);
    const answer = gitBytes(folder, ['cat-file', '--batch'], { input: `${part.join('\n')}\n` });
    let at = 0;
    for (const id of part) {
      const end = answer.indexOf(10, at);
      const [, type, size] = answer.toString('utf8', at, end).split(' ');
      if (type !== kind) throw new Error(`Git does not have the content ${id}.`);
      at = end + 1 + Number(size);
      yield [id, answer.subarray(end + 1, at++)];
    }
  }
}

/**
 * What else stands in the head of a commit, besides the people and what Git needs itself. After the
 * merge of a signed tag, that is the whole tag, with its text and who made it.
 */
export function* headsOf(
  folder: string,
  commits: readonly Commit[],
): Generator<[id: string, head: string]> {
  const ids = commits.map(({ id }) => id);
  for (const [id, content] of contentsOf(folder, ids, 'commit')) {
    const [head = ''] = content.toString('utf8').split('\n\n', 1);
    yield [
      id,
      head
        .replace(/^(?:tree|parent|author|committer|encoding) .*$/gm, '')
        .replace(/^gpgsig(?:-sha256)? .*(?:\n .*)*/gm, '')
        .trim(),
    ];
  }
}

export interface Tag {
  name: string;
  /** Old tags have none. Then both texts are empty. */
  tagger: Person;
  message: string;
  /** A tag can point at another tag. */
  object: string;
}

/** A tag with a text of its own, or nothing when the id is something else. */
export function tagOf(folder: string, id: string): Tag | undefined {
  if (git(folder, ['cat-file', '-t', id]) !== 'tag') return undefined;
  const text = git(folder, ['cat-file', 'tag', id]);
  const [head = ''] = text.split('\n\n', 1);
  const line = (name: string) => new RegExp(`^${name} (.*)$`, 'm').exec(head)?.[1] ?? '';
  const [, name = '', mail = ''] = /^(.*?) ?<([^>]*)>/.exec(line('tagger')) ?? [];
  return {
    name: line('tag'),
    tagger: { name, mail },
    message: text.slice(head.length),
    object: line('object'),
  };
}

/** Everybody who is named in the commits, with their number of commits. */
export function peopleOf(commits: readonly Commit[]): (Person & { commits: number })[] {
  const all = new Map<string, Person & { commits: number }>();
  for (const { author, committer } of commits) {
    const both = new Map([author, committer].map((person) => [asLine(person), person]));
    for (const [key, person] of both) {
      const known = all.get(key) ?? { ...person, commits: 0 };
      all.set(key, { ...known, commits: known.commits + 1 });
    }
  }
  return [...all.values()];
}

export const asLine = ({ name, mail }: Person) => `${name} <${mail}>`;
