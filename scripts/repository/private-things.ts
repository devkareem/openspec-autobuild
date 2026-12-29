// What counts as private. General things are known by their form: keys, mail addresses and home
// folders. Names are known only from a list on the owner's computer.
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
    // /Users/... of macOS, /home/... of Linux, and /c/Users/... or /mnt/c/Users/... on Windows.
    String.raw`(?<![\w.~/\\-])(?:(?:\/mnt|\/cygdrive)?\/[a-z])?(?:\\?\/)+(?:Users|home)(?:\\?\/)+${OWNER}`,
    String.raw`%2[Ff](?:Users|home)%2[Ff]${OWNER}`,
    // \home\... and \Users\... in a network path, such as the one of Linux inside of Windows.
    String.raw`(?<!\\)\\+(?:[Uu]sers|home)\\+${OWNER}`,
    // Claude Code makes one name out of a path for the folder of a project.
    String.raw`(?:(?<![A-Za-z])[A-Za-z]--|projects[\\/]+-)(?:Users|home)-([^\\/\s"'\x60<>.-]+)`,
  ].join('|'),
  'g',
);

/** The start is enough to find the place, and a log that others can read does not repeat the rest. */
const start = (text: string, length = 1) => `${Array.from(text).slice(0, length).join('')}…`;

function general(text: string): Hit[] {
  const hits: Hit[] = [];
  for (const [what, form] of KEYS)
    for (const { 0: key, index } of text.matchAll(form))
      hits.push({ what: `${what} (${start(key, 4)})`, index });
  for (const { 0: mail, index } of text.matchAll(MAIL))
    if (!NOBODYS_MAIL.some((form) => form.test(mail)))
      hits.push({ what: `a mail address (${start(mail)})`, index });
  for (const match of text.matchAll(HOME)) {
    const name = (match.slice(1).find(Boolean) ?? '').replace(/[.!]+$/, '');
    if (/[\p{L}\p{N}]/u.test(name) && !NOBODYS_HOME.test(name))
      hits.push({ what: `the home folder of a person (${start(name)})`, index: match.index });
  }
  return hits;
}

const named = (text: string, names: readonly Name[]): Hit[] =>
  names.flatMap(({ line, form }) =>
    [...text.matchAll(form)].map(({ index }) => ({
      what: `the name in line ${line} of your list`,
      index,
    })),
  );

/** Everything private in a text. Letters with accents are written in two ways, and both count. */
export function look(text: string, names: readonly Name[]): Hit[] {
  const plain = text.normalize('NFC');
  return [...named(plain, names), ...general(plain)].sort((a, b) => a.index - b.index);
}

/** The same for the bytes of a file, with the line of each hit. */
export function lookInFile(
  content: Buffer,
  names: readonly Name[],
): { hits: { what: string; line?: number }[]; readable: boolean } {
  const text = decode(content).normalize('NFC');
  if (!text.includes('\0')) {
    let [line, next] = [1, text.indexOf('\n')];
    return {
      readable: true,
      hits: look(text, names).map(({ what, index }) => {
        for (; next !== -1 && next < index; next = text.indexOf('\n', next + 1)) line++;
        return { what, line };
      }),
    };
  }
  // A picture or a program. Its texts are read, but nobody can read here what a picture shows.
  // Inside of it, each letter can have an empty byte next to it. Other empty bytes end a text.
  const dense = text.replace(/([\x20-\x7e])\0(?=[\x20-\x7e](?:[^\x20-\x7e]|$))/g, '$1');
  const words = (dense.match(/[\x20-\x7e]{8,}/g) ?? []).join('\n');
  return {
    readable: false,
    hits: [...named(dense, names), ...general(words)].map(({ what }) => ({ what })),
  };
}

/** PowerShell on Windows writes UTF-16 by itself, and a search for plain bytes would miss it. */
function decode(content: Buffer): string {
  if (content[0] === 0xff && content[1] === 0xfe) return content.toString('utf16le', 2);
  if (content[0] === 0xfe && content[1] === 0xff)
    return Buffer.from(content.subarray(2, content.length - (content.length % 2)))
      .swap16()
      .toString('utf16le');
  return content.toString('utf8');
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
