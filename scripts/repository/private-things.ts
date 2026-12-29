// What counts as private. General things are known by their form: keys, mail addresses and home
// folders. Names are known only from a list on the owner's computer.
import { isUtf8 } from 'node:buffer';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { Problem } from '../../src/messages/index.ts';
import { git } from './git.ts';

/** Where the list of private names is expected. Git ignores this folder. */
export const LIST = '.autobuild/private-names.txt';

export interface Name {
  /** The line in the list. Messages say this number, and never the name. */
  line: number;
  form: RegExp;
}

export interface Hit {
  what: string;
  index: number;
  length: number;
}

/**
 * Mail addresses that belong to nobody. If the search stops at something that is not private, add it
 * here or below, so that everybody can see the decision.
 */
const NOBODYS_MAIL = [
  /@(?:[\w-]+\.)*example\.(?:com|org|net)$/i,
  /\.(?:example|test|invalid|localhost)$/i,
  /@users\.noreply\.github\.com$/i,
  /^noreply@(?:github|anthropic)\.com$/i,
  // The user of Git on a server, such as in the address of a repository.
  /^git@/i,
  // Not mail at all: the version behind the name of a package, and a picture for sharp screens.
  /@\d+\.\d/,
  /@\dx\.\w+$/i,
];

/** Home folders that belong to nobody: placeholders, and the test computers of GitHub. */
const NOBODYS_HOME =
  /^(?:runner|runneradmin|runner~1|node|users?|username|your-?name|name|you|me|someone|somebody|example|public|default|shared|linuxbrew)$/i;

// None of these may begin anew inside of what it has just read. In a long line without spaces, such as
// in a packed file, that would take hours.
const KEYS: [string, RegExp][] = [
  ['a key of an AI service', /\bsk-(?:ant-[a-z0-9]|(?:(?:proj|svcacct|admin)-)?[\w-]{20})[\w-]*/gi],
  ['a key of GitHub', /\b(?:gh[pousr]_|github_pat_)\w{20,}/g],
  ['a key of GitLab', /\bglpat-[\w-]{20,}/g],
  ['a key of npm', /\bnpm_[A-Za-z0-9]{36}/g],
  ['a key of Amazon', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g],
  ['a key of Google', /\bAIza[\w-]{35}/g],
  ['a key of Slack', /\bxox[a-z]-[\w-]{10,}/g],
  ['a key of Stripe', /\b[rs]k_live_\w{16,}/g],
  ['a key of Hugging Face', /\bhf_[A-Za-z0-9]{30,}/g],
  ['a sign-in token', /(?<![\w-])eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/g],
  ['a private key', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY/g],
  [
    'a password in an address',
    /\b[a-z][a-z0-9+.-]{0,20}:\/\/[^\s:/@"'`<>{}$]+:[^\s/@"'`<>{}$]+@/gi,
  ],
];

const MAIL =
  /(?<![\p{L}\p{N}_.+-])[\p{L}\p{N}_.+-]+@(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}(?![\p{L}\p{N}_])/gu;

const OWNER = String.raw`([^\\/\s"'\x60<>|:*?,;(){}\[\]$%]+)`;
/** Each has the name of the person in brackets. The first one that fits counts. */
const HOME = new RegExp(
  [
    // C:\Users\..., also with / or doubled signs, and the way an address writes them.
    String.raw`(?<![A-Za-z])[A-Za-z](?::|%3[Aa])(?:[\\/]|%5[Cc]|%2[Ff])+[Uu][Ss][Ee][Rr][Ss](?:[\\/]|%5[Cc]|%2[Ff])+${OWNER}`,
    // /Users/... of macOS and /home/... of Linux, also below the places where some systems keep them.
    String.raw`(?<![\w.~/\\-])(?:\/(?:var|usr|export|host|hostfs|System\/Volumes\/Data))?(?:\\?\/)+(?:Users|home)(?:\\?\/)+${OWNER}`,
    // The same folder of Windows in Git Bash, Cygwin, WSL and Docker Desktop: /c/Users/..., /mnt/c/Users/...
    String.raw`(?<![\w.~/\\-])(?:\/(?:mnt|cygdrive|host_mnt|run\/desktop\/mnt\/host))?\/[A-Za-z]\/[Uu]sers\/+${OWNER}`,
    // Linux inside of Windows, with / instead of \.
    String.raw`\/\/wsl(?:\.localhost|\$)\/[^\/\s"'\x60<>|]+\/+home\/+${OWNER}`,
    String.raw`%2[Ff](?:Users|home)%2[Ff]${OWNER}`,
    // \home\... and \Users\... in a network path, such as the one of Linux inside of Windows.
    String.raw`(?<!\\)\\+(?:[Uu]sers|home)\\+${OWNER}`,
    // Claude Code makes one name out of a path for the folder of a project.
    String.raw`(?:(?<![A-Za-z])[A-Za-z]--|projects[\\/]+-(?:mnt-)?(?:[a-z]-)?)(?:Users|home)-([^\\/\s"'\x60<>.-]+)`,
  ].join('|'),
  'g',
);

/** The start is enough to find the place, and a log that others can read does not repeat the rest. */
const start = (text: string, length = 1) => `${Array.from(text).slice(0, length).join('')}…`;

function general(text: string): Hit[] {
  const hits: Hit[] = [];
  for (const [what, form] of KEYS)
    for (const { 0: key, index } of text.matchAll(form))
      hits.push({ what: `${what} (${start(key, 4)})`, index, length: key.length });
  for (const { 0: mail, index } of text.matchAll(MAIL))
    if (!NOBODYS_MAIL.some((form) => form.test(mail)))
      hits.push({ what: `a mail address (${start(mail)})`, index, length: mail.length });
  for (const match of text.matchAll(HOME)) {
    const name = (match.slice(1).find(Boolean) ?? '').replace(/[.!]+$/, '');
    if (/[\p{L}\p{N}]/u.test(name) && !NOBODYS_HOME.test(name))
      hits.push({
        what: `the home folder of a person (${start(name)})`,
        index: match.index,
        length: match[0].length,
      });
  }
  return hits;
}

const named = (text: string, names: readonly Name[]): Hit[] =>
  names.flatMap(({ line, form }) =>
    [...text.matchAll(form)].map(({ 0: { length }, index }) => ({
      what: `the name in line ${line} of your list`,
      index,
      length,
    })),
  );

/** Only the names from the list, for who wrote something. An address belongs to every commit. */
export const lookForNames = (text: string, names: readonly Name[]): string[] => [
  ...new Set(named(text.normalize('NFC'), names).map(({ what }) => what)),
];

/** Everything private in a text. Letters with accents are written in two ways, and both count. */
export function look(text: string, names: readonly Name[]): Hit[] {
  const plain = text.normalize('NFC');
  return [...named(plain, names), ...general(plain)].sort((a, b) => a.index - b.index);
}

/** The text without what is private in it, for a message that can be pasted somewhere. */
export function hide(text: string, names: readonly Name[]): string {
  const plain = text.normalize('NFC');
  let [shown, from] = ['', 0];
  for (const { index, length } of look(plain, names)) {
    if (index >= from) shown += plain.slice(from, index) + start(plain.slice(index));
    from = Math.max(from, index + length);
  }
  return shown + plain.slice(from);
}

/** The same for the bytes of a file, with the line of each hit. */
export function lookInFile(
  content: Buffer,
  names: readonly Name[],
): { hits: { what: string; line?: number }[]; readable: boolean } {
  const text = decode(content).normalize('NFC');
  if (!text.includes('\0')) {
    const hits = withLines(text, names);
    // Older programs on Windows write a letter with an accent as one byte.
    if (!hasMark(content) && !isUtf8(content))
      for (const hit of withLines(new TextDecoder('windows-1252').decode(content), names))
        if (!hits.some(({ what, line }) => what === hit.what && line === hit.line)) hits.push(hit);
    return { readable: true, hits };
  }
  // A picture or a program. Its texts are read, but nobody can read here what a picture shows.
  // Inside of it, each letter can have an empty byte next to it. Other empty bytes end a text.
  const dense = text.replace(/([\x20-\x7e])\0(?=[\x20-\x7e](?:[^\x20-\x7e]|$))/g, '$1');
  const words = (dense.match(/[\x20-\x7e]{8,}/g) ?? []).join('\n');
  const found = [...named(dense, names), ...general(words)].map(({ what }) => what);
  // It can also be a text in UTF-16 without a mark at its start, in a script without these letters.
  for (const wide of [content, swapped(content)])
    for (const what of lookForNames(wide.toString('utf16le'), names))
      if (!found.includes(what)) found.push(what);
  return { readable: false, hits: found.map((what) => ({ what })) };
}

function withLines(text: string, names: readonly Name[]): { what: string; line: number }[] {
  const plain = text.normalize('NFC');
  let [line, next] = [1, plain.indexOf('\n')];
  return look(plain, names).map(({ what, index }) => {
    for (; next !== -1 && next < index; next = plain.indexOf('\n', next + 1)) line++;
    return { what, line };
  });
}

/** The two bytes at the start of UTF-16 say which half of each letter comes first. */
const hasMark = (content: Buffer) =>
  (content[0] === 0xff && content[1] === 0xfe) || (content[0] === 0xfe && content[1] === 0xff);

const swapped = (content: Buffer) =>
  Buffer.from(content.subarray(0, content.length - (content.length % 2))).swap16();

/** PowerShell on Windows writes UTF-16 by itself, and a search for plain bytes would miss it. */
function decode(content: Buffer): string {
  if (!hasMark(content)) return content.toString('utf8');
  return (content[0] === 0xff ? content : swapped(content)).toString('utf16le', 2);
}

/** "Green Door" also finds green-door, green_door and GreenDoor. */
function asForm(name: string): RegExp {
  const words = name
    .normalize('NFC')
    .split(/[\s_-]+/)
    .filter(Boolean);
  return new RegExp(
    words.map((word) => word.replace(/[$()*+./?[\\\]^{|}]/g, '\\$&')).join('(?:[\\s_-]|%20)*'),
    'giu',
  );
}

/**
 * The list of the owner. A second working folder of the same repository uses the one of the first.
 * Without a list nobody can say that no name is in there, so that stops everything.
 */
export function readNames(top: string): Name[] {
  const shared = git(top, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  const places = [top, ...(basename(shared) === '.git' ? [dirname(shared)] : [])];
  const file = places.map((place) => join(place, LIST)).find((path) => existsSync(path));
  if (file === undefined)
    throw new Problem(
      `The list of private names is missing, so nobody can say if one of them is in here.`,
      `Make the file ${join(top, LIST)} with one name on each line. Git ignores it. If you have no private names, leave it empty.`,
    );
  return decode(readFileSync(file))
    .replace(/^\ufeff/, '')
    .split(/\r?\n/)
    .map((text, index) => ({ line: index + 1, text: text.trim() }))
    .filter(({ text }) => /[^\s_-]/.test(text) && !text.startsWith('#'))
    .map(({ line, text }) => ({ line, form: asForm(text) }));
}
