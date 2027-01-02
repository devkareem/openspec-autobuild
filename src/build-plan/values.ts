// What the checks get from the person that is in no commit: the files and the variables that the plan names.
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { parseEnv } from 'node:util';
import { digest } from './disk.js';
import type { Plan } from './file.js';
import { hidingNamed, type Passed } from './hide.js';
import { readNames, valueOf, type Named } from './named.js';

/** One variable. Several files can have the same one, and each tool reads them in its own order. So none is the right one. */
export interface Value {
  name: string;
  value: string;
  from: string;
  /** The person has named it under "secrets", so nobody may see anything of it. */
  isNamed: boolean;
}

/** A place of a name under "secrets". In a variable, it has no line. */
export interface Unclear {
  name: string;
  from: string;
  line?: number;
}

export interface Given {
  /** From the terminal, and from files that have them in lines such as "NAME=value". */
  values: readonly Value[];
  /** Another one as soon as any of it is different. */
  print: string;
  /** All of it, so that nobody sees what a check prints of it. */
  passed: readonly Passed[];
  /** The files that are missing there, because they are too large or no text. */
  notRead: readonly string[];
  /** What the person has named under "secrets", with all that is hidden for it. */
  named: readonly Named[];
  /** Every place in which such a name stands, and nobody can tell its value for certain. */
  unclear: readonly Unclear[];
  /** The names that stand nowhere or have no value, so nothing is hidden for them. */
  notFound: readonly string[];
  /** Takes only the values of these out of a text. */
  hide: (text: string) => string;
}

const TERMINAL = 'this terminal';
/** Nobody looks into files that are larger, such as the copy of a database, or into more than so much of all. */
const LARGEST = 256 * 1024;
const LARGEST_TOGETHER = 1024 * 1024;
const LARGEST_OF_COMMIT = 1024 * 1024;

/** What is in a file. Nothing when it is no text, and both meanings when it can have two. */
function textsOf(bytes: Buffer): string[] {
  const as = (encoding: string) => new TextDecoder(encoding).decode(bytes);
  // Windows PowerShell writes files with two bytes for each sign, and says so at their beginning.
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return [as('utf-16le')];
  if (bytes.includes(0)) return [];
  const text = as('utf-8');
  return text.includes('\ufffd') ? [text, as('windows-1252')] : [text];
}

export function givenTo(project: string, { files, values: names, secrets }: Plan): Given {
  const isSame = (one: string, other: string) => one.toLowerCase() === other.toLowerCase();
  const isNamed = (name: string) => secrets.some((secret) => isSame(secret, name));
  let room = LARGEST_TOGETHER;
  const contents = files.map((from) => {
    try {
      const content = readFileSync(join(project, from));
      const isRead = content.length <= Math.min(LARGEST, room);
      if (isRead) room -= content.length;
      return { from, content, texts: isRead ? textsOf(content) : [] };
    } catch {
      // It is not there now. Whoever makes a copy says so.
      return { from, content: null, texts: [] };
    }
  });
  const inTerminal = (all: readonly string[]) =>
    all.flatMap((name): Value[] => {
      const value = process.env[name];
      return value === undefined ? [] : [{ name, value, from: TERMINAL, isNamed: isNamed(name) }];
    });
  const ofTerminal = inTerminal(names);
  // Whatever a file is called. In one that has no such lines, there are none.
  const ofFiles = contents.flatMap(({ from, texts: [text = ''] }) =>
    Object.entries(parseEnv(text)).map(([name, value = '']): Value => ({
      name,
      value,
      from,
      isNamed: isNamed(name),
    })),
  );
  const values = [...ofTerminal, ...ofFiles];
  // A check also gets what the system sets, such as the name of the person, without a word in the plan.
  const ofSystem = inTerminal(secrets.filter((secret) => !names.includes(secret)));
  const named = [...ofTerminal.filter((one) => one.isNamed), ...ofSystem].flatMap(
    ({ name, value }) => valueOf(name, value),
  );
  const passed = [
    ...contents.flatMap(({ from, texts }) => texts.map((text) => ({ from, text, isFile: true }))),
    ...[...ofTerminal, ...ofSystem].map(({ name, value }) => ({
      ...{ from: name, text: value, isFile: false },
    })),
  ];
  // A file in an older encoding is there twice, with the same places.
  const unclear = new Map<string, Unclear>();
  for (const { from, text, isFile } of passed) {
    const found = readNames(text, secrets);
    named.push(...found.named);
    for (const { name, line } of found.unclear)
      unclear.set(`${name} ${line} ${from}`, { name, from, ...(isFile ? { line } : {}) });
  }
  const prints = contents.map(({ from, content }) => [from, content && digest(content)]);
  return {
    values,
    print: digest(
      JSON.stringify([
        prints,
        ofTerminal.map(({ name, value }) => ({ name, value, from: TERMINAL })),
      ]),
    ),
    passed,
    notRead: contents
      .filter(({ content, texts }) => content?.length && texts.length === 0)
      .map(({ from }) => from),
    named,
    unclear: [...unclear.values()],
    notFound: secrets.filter(
      (secret) => ![...named, ...unclear.values()].some(({ name }) => isSame(name, secret)),
    ),
    hide: hidingNamed(named),
  };
}

/**
 * Everything that the last commit has, in its fresh copy: the names of its files, and the texts in them. What cannot be
 * read is left out, because then only more is hidden.
 */
export function* textsOfCommit(
  copy: string,
  files: ReadonlyMap<string, string>,
): Generator<string> {
  for (const path of files.keys()) {
    yield path;
    try {
      const file = join(copy, path);
      // A link can lead to a file that the person passes on, or to one that is not in the commit at all.
      const about = lstatSync(file);
      if (about.isFile() && about.size <= LARGEST_OF_COMMIT) yield* textsOf(readFileSync(file));
    } catch {
      // Such as one of a part that Git has not fetched.
    }
  }
}

/** Only whole words of letters, numbers, dots and hyphens. Nothing else of a value is ever shown. */
const WORD = /^[\w.-]+$/;
const OF_PLACE = /(?:HOST|HOSTNAME|SERVER|DATABASE|DB|DBNAME|DB_NAME)$/i;
const OF_PORT = /PORT$/i;
const ADDRESS =
  /^([a-z][a-z\d+.-]*:\/\/)(?:[^/?#@]*@)?([a-z\d.-]+(?::\d+)?)(\/[\w.-]+)?(?:[?;,/][^@]*)?$/i;

/** Where a value leads, such as postgres://localhost:5432/shop. Undefined when it could show a secret. */
function placeIn({ name, value, isNamed }: Value): string | undefined {
  if (isNamed) return undefined;
  const file = /^file:(?:\/{0,3}[a-z]:)?[\w./\\ -]+/i.exec(value)?.[0];
  if (file !== undefined) return file;
  if (isAbsolute(value) && existsSync(value)) return value;
  if (OF_PLACE.test(name) && WORD.test(value)) return value;
  // Other names have this end too, such as SUPPORT.
  if (OF_PORT.test(name) && /^\d{1,5}$/.test(value)) return value;
  const [, scheme = '', host, database = ''] = ADDRESS.exec(value) ?? [];
  if (host === undefined) return undefined;
  // The path of a page on the web can be a secret itself.
  return /^https?:/i.test(scheme) ? scheme + host : scheme + host + database;
}

/** Where each variable leads that this text names, in every file that has it. */
export function placesOf(text: string, values: readonly Value[]): string {
  const words = text.split(/[^\w]+/);
  const named = values.filter(({ name }) => words.includes(name));
  const isTwice = named.some(({ name }, i) => named.findIndex((one) => one.name === name) < i);
  return [
    ...named.map((value) => {
      const { name, from, isNamed } = value;
      const place = placeIn(value);
      if (place !== undefined) return ` ${name} in ${from} leads to ${place}.`;
      const why = isNamed ? 'you have named it under "secrets"' : 'it could hold a secret';
      return ` ${name} in ${from} is not shown, because ${why}.`;
    }),
    ...(isTwice ? [' Nobody knows here which of them the command reads.'] : []),
  ].join('');
}
