// What counts as private in a text: names from the owner's list, keys, mail addresses and home folders.
//
// Each has one plain rule that errs on the side of finding too much. A finding too much costs a person a
// minute. A missed one cannot be taken back.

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

/** Home folders that belong to nobody: placeholders, the test computers of GitHub, and source files. */
const NOBODYS_HOME = [
  /^(?:runner|runneradmin|runner~1|node|users?|username|your-?name|name|you|me|someone|somebody|example|public|default|shared|linuxbrew)$/i,
  /\.(?:[cm]?[jt]sx?|html?|css|md|json|astro|vue|php|py)$/i,
];

/**
 * One way to write what can be written in several: letters with accents, letters of double width, signs
 * in an address such as %40, and the colors of a terminal. The lines stay the same.
 */
export const plain = (text: string) =>
  text
    .normalize('NFKC')
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b?\[[\d;]*\dm/g, '')
    .replace(/%([2-7][0-9a-f])/gi, (_, code: string) => String.fromCharCode(parseInt(code, 16)));

const escaped = (text: string) => text.replace(/[$()*+./?[\\\]^{|}]/g, '\\$&');

/**
 * The letters and numbers of a name, in any case, with any other signs or none between its words. It is
 * found everywhere, also inside of other words, because no rule about words fits every language.
 */
export function formOf(name: string): RegExp {
  const words = plain(name)
    .split(
      /[^\p{L}\p{M}\p{N}]+|(?<=\p{Ll})(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})|(?<=\p{L})(?=\p{N})|(?<=\p{N})(?=\p{L})/u,
    )
    .filter(Boolean);
  // One letter would be everywhere, so its signs belong to it, such as in C++.
  const form =
    words.join('').length > 1
      ? words.join('[^\\p{L}\\p{N}]*')
      : escaped(plain(name)).replace(/\s+/g, '\\s+');
  return new RegExp(form, 'giu');
}

const kind = (one: string) => (/\d/.test(one) ? 0 : one < 'a' ? 1 : 2);

/**
 * Nobody types this: numbers, small and capital letters take turns again and again, and there are hardly
 * any words in it.
 */
function isRandom(text: string): boolean {
  const signs = text.replace(/[^A-Za-z0-9]/g, '');
  if (!/\d/.test(signs)) return false;
  let turns = 0;
  for (let index = 1; index < signs.length; index++)
    if (kind(signs.charAt(index)) !== kind(signs.charAt(index - 1))) turns++;
  const words = (signs.match(/[A-Z]?[a-z]{3,}/g) ?? []).join('');
  return turns >= signs.length * 0.3 && words.length < signs.length * 0.65;
}

/** The number of a commit, a file or a session, or a checksum. It is no secret, unless its name says so. */
const isNumber = (text: string) => /^(?:[0-9a-f_-]+$|sha\d+-)/i.test(text);

/** How common keys begin. Others are found by their random signs, or by the name in front of them. */
const STARTS = [
  ...[
    'sk-ant-',
    'sk-(?=[\\w-]{0,60}\\d)',
    'xai-',
    'gsk_',
    'hf_',
    'gh[pousr]_',
    'github_pat_',
    'glpat-',
  ],
  ...[
    'npm_',
    'pypi-',
    'dckr_[a-z]+_',
    'do[opr]_v1_',
    'shp[a-z]{2}_',
    'xox[a-z]-',
    'xapp-',
    'SG\\.',
  ],
  ...[
    '[rs]k_live_',
    'GOCSPX-',
    'AIza',
    'lin_api_',
    'ntn_',
    'sbp_',
    '(?:AKIA|ASIA)(?=[0-9A-Z]{16})',
  ],
].join('|');

// None of these may begin anew inside of what it has just read. In a long line without spaces, such as
// in a packed file, that would take hours.
const KEYS: { form: RegExp; isKey?: (value: string) => boolean; what?: string }[] = [
  { form: new RegExp(`(?<![A-Za-z0-9])(?:${STARTS})[\\w.-]{16,}`, 'g') },
  { form: /(?<![\w-])sk-ant-\w+/g },
  { form: /(?<![\w-])eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/g },
  {
    form: /(?<!sha\d+-[\w+/]{0,90})(?<![\w-])[\w-]{30,}/g,
    isKey: (run) => isRandom(run) && !isNumber(run),
  },
  {
    form: /(?:secret|token|passw(?:or)?d|(?:api|access|account|private)[_-]?key)s?["']?\s{0,9}(?::|=>?)\s{0,9}["']?([\w+/=.~!@#$%^&*-]{16,200})/gi,
    isKey: isRandom,
  },
  { form: /https:\/\/hooks\.slack\.com\/[\w/-]{20,}/g },
  { form: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY/g, what: 'a private key' },
  {
    form: /\b[a-z][a-z0-9+.-]{0,20}:\/\/[^\s:/@"'`<>{}$]+:[^\s/@"'`<>{}$]+@/gi,
    what: 'a password in an address',
  },
];

const MAIL =
  /(?<![\p{L}\p{N}_.+-])[\p{L}\p{N}_.+-]+@(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}(?![\p{L}\p{N}_])/gu;

const FOLDER = /(?<![\\/])[\\/]+(Users|users|home)[\\/]+([^\\/\s"'`<>|:*?,;(){}[\]$%]+)/g;
/** Claude Code makes one name out of a path for the folder of a project. */
const JOINED = /(?<![\w-])(?:[A-Za-z]-|-mnt-[a-z])?-(?:Users|home)-([^\\/\s"'`<>.-]+)/g;

const ENDS_PATH = ' \t\r\n"\'`<>|,;=()[]{}:';

/** Is this folder at the top of a computer, and not a part of a project or a page on the web? */
function isAtTheTop(text: string, index: number, folder: string): boolean {
  let from = index;
  while (from > 0 && index - from < 150 && !ENDS_PATH.includes(text.charAt(from - 1))) from--;
  const path = text.slice(from, index);
  const front = text.slice(Math.max(0, from - 10), from);
  if (/https?:$/i.test(front)) return false;
  // Without a capital letter, only behind a drive of Windows: C:\users, /c/users.
  if (folder === 'users')
    return path ? /(?:^|[\\/])[A-Za-z]$/.test(path) : /(?:^|[^A-Za-z])[A-Za-z]:$/.test(front);
  return !/^[\w.~]/.test(path);
}

/** The start is enough to find the place, and a log that others can read does not repeat the rest. */
const start = (text: string, length = 1) => `${Array.from(text).slice(0, length).join('')}…`;

/** Without what is a part of an earlier and longer one. */
function outer(hits: Hit[]): Hit[] {
  let end = 0;
  return hits
    .sort((a, b) => a.index - b.index || b.length - a.length)
    .filter(({ index, length }) => {
      if (index + length <= end || index < end) return false;
      end = index + length;
      return true;
    });
}

function keysIn(text: string): Hit[] {
  return outer(
    KEYS.flatMap(({ form, isKey, what }) =>
      [...text.matchAll(form)]
        .filter((match) => !isKey || isKey(match[1] ?? match[0]))
        .map(({ 0: all, 1: value, index }) => {
          const key = value ?? all;
          return {
            what: what ?? `a key (${start(key, 4)})`,
            index: index + all.length - key.length,
            length: key.length,
          };
        }),
    ),
  );
}

export function general(text: string): Hit[] {
  const hits = keysIn(text);
  for (const { 0: mail, index } of text.matchAll(MAIL))
    if (!NOBODYS_MAIL.some((form) => form.test(mail)))
      hits.push({ what: `a mail address (${start(mail)})`, index, length: mail.length });
  const homes = [
    ...[...text.matchAll(FOLDER)]
      .filter(({ 1: folder = '', index }) => isAtTheTop(text, index, folder))
      .map(({ 0: all, 2: name = '', index }) => ({ all, name, index })),
    ...[...text.matchAll(JOINED)].map(({ 0: all, 1: name = '', index }) => ({ all, name, index })),
  ];
  for (const { all, name, index } of homes) {
    const person = name.replace(/[.!]+$/, '');
    if (/[\p{L}\p{N}]/u.test(person) && !NOBODYS_HOME.some((form) => form.test(person)))
      hits.push({
        what: `the home folder of a person (${start(person)})`,
        index,
        length: all.length,
      });
  }
  return hits;
}

export const named = (text: string, names: readonly Name[]): Hit[] =>
  names.flatMap(({ line, form }) =>
    [...text.matchAll(form)].map(({ 0: { length }, index }) => ({
      what: `the name in line ${line} of your list`,
      index,
      length,
    })),
  );

/** Everything private in a text. */
export function look(text: string, names: readonly Name[]): Hit[] {
  const all = plain(text);
  return [...named(all, names), ...general(all)].sort((a, b) => a.index - b.index);
}

/** Only the names from the list, for who wrote something. An address belongs to every commit. */
export const lookForNames = (text: string, names: readonly Name[]): string[] => [
  ...new Set(named(plain(text), names).map(({ what }) => what)),
];

/** The text without what is private in it, for a message that can be pasted somewhere. */
export function hide(text: string, names: readonly Name[]): string {
  const all = plain(text);
  const hits = look(all, names);
  if (!hits.length) return text;
  let [shown, from] = ['', 0];
  for (const { index, length } of hits) {
    if (index >= from) shown += all.slice(from, index) + start(all.slice(index));
    from = Math.max(from, index + length);
  }
  return shown + all.slice(from);
}
