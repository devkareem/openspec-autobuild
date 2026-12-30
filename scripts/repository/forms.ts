// What counts as private in a text: names from the owner's list, keys, mail addresses and home folders.
//
// Each has one plain rule that errs on the side of finding too much. A finding too much costs a person a
// minute. A missed one cannot be taken back. No rule looks at the signs around it, because anything can
// stand there, and no rule knows how a text was written. That is the matter of readings() alone.

export interface Name {
  /** The line in the list. Messages say this number, and never the name. */
  line: number;
  form: RegExp;
}

/** Something private, with the line of the text. */
export interface Hit {
  what: string;
  line: number;
}

interface Place {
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

/** Letters with accents, letters of double width, and the colors of a terminal, all written in one way. */
const plain = (text: string) =>
  text
    .normalize('NFKC')
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b?\[[\d;]*\dm/g, '')
    .replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, '');

const ACCENTS: Record<string, string> = {
  ...{ uml: '\u0308', acute: '\u0301', grave: '\u0300', circ: '\u0302', tilde: '\u0303' },
  ...{ ring: '\u030a', cedil: '\u0327', caron: '\u030c' },
};
const ENTITIES: Record<string, string> = {
  ...{ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', commat: '@', period: '.' },
  ...{ sol: '/', bsol: '\\', colon: ':', lowbar: '_', hyphen: '-', dash: '-', num: '#', shy: '' },
  ...{
    szlig: 'ß',
    oslash: 'ø',
    Oslash: 'Ø',
    aelig: 'æ',
    AElig: 'Æ',
    eth: 'ð',
    thorn: 'þ',
    lstrok: 'ł',
  },
};

/** The sign with this number. A line break or another code becomes a space, so that the lines stay. */
const sign = (code: number) => (code > 0x1f && code < 0x110000 ? String.fromCodePoint(code) : ' ');

/** The letters that these bytes mean, or one letter for each when they are not UTF-8. */
function letters(codes: readonly number[]): string {
  const bytes = Buffer.from(codes);
  const text = bytes.toString('utf8');
  return Array.from(text.includes('\ufffd') ? bytes.toString('latin1') : text)
    .map((one) => sign(one.codePointAt(0) ?? 0))
    .join('');
}

/** Takes away one layer of the ways in which programs write signs: HTML, code and JSON, links, Markdown. */
const unwrap = (text: string) =>
  text
    .replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,8}));/gi, (all, decimal, hex, name) => {
      if (decimal) return sign(Number(decimal));
      if (hex) return sign(parseInt(String(hex), 16));
      const [, letter = '', accent = ''] = /^(\w)(\w+)$/.exec(String(name)) ?? [];
      return ENTITIES[String(name)] ?? (ACCENTS[accent] ? letter + ACCENTS[accent] : all);
    })
    .replace(/(?:\\{1,8}x[\da-f]{2})+/gi, (all) =>
      letters([...all.matchAll(/x(..)/gi)].map(([, hex = '']) => parseInt(hex, 16))),
    )
    .replace(/(?:\\{1,8}[0-3][0-7]{2})+/g, (all) =>
      letters([...all.matchAll(/\d{3}/g)].map(([octal]) => parseInt(octal, 8))),
    )
    .replace(/\\{1,8}u\{?([\da-f]{4,6})\}?/gi, (all, hex: string) => {
      const code = parseInt(hex.slice(0, all.includes('{') ? 6 : 4), 16);
      return `${code > 0x1f ? String.fromCodePoint(Math.min(code, 0x10ffff)) : ' '}${all.includes('{') ? '' : hex.slice(4)}`;
    })
    .replace(/(?:%[\da-f]{2})+/gi, (all) =>
      letters([...all.matchAll(/%(..)/g)].map(([, hex = '']) => parseInt(hex, 16))),
    )
    .replace(/\\{1,8}([_*@+.&#~!()[\]{}-])/g, '$1');

/**
 * The text as it is, and as a person would read it after all programs took their layers away. Both are
 * searched, because a path such as C:\u0041 can look like a layer and is none.
 */
function readings(text: string): string[] {
  const first = plain(text);
  let last = first;
  for (let layer = 0; layer < 3; layer++) {
    const next = plain(unwrap(last));
    if (next === last) break;
    last = next;
  }
  return first === last ? [first] : [first, last];
}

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
 * How little a text looks like typed by a person: how often numbers, small and capital letters take turns,
 * and how much of it is words. The limits below come from 40,000 random values and real code of others.
 */
function looks(text: string) {
  const signs = text.replace(/[^A-Za-z0-9]/g, '');
  let turns = 0;
  for (let index = 1; index < signs.length; index++)
    if (kind(signs.charAt(index)) !== kind(signs.charAt(index - 1))) turns++;
  const words = (signs.match(/[A-Z]?[a-z]{3,}/g) ?? []).join('').length;
  return {
    long: signs.length >= 16,
    number: /\d/.test(signs),
    turns: turns / signs.length,
    words: words / signs.length,
  };
}

/** The number of a commit, a file or a session, or a checksum. It is no secret, unless its name says so. */
const isNumber = (text: string) => /^(?:[0-9a-f_-]+$|sha\d+-)/i.test(text);

/** Without a name in front of it, only something long that nobody types is a key. */
function isKey(run: string): boolean {
  const { number, turns, words } = looks(run);
  return number && turns >= 0.3 && words < 0.65 && !isNumber(run);
}

/** The name in front of it says that it is a secret. In 1 of 200 random values with 20 signs, this errs. */
function isSecret(value: string): boolean {
  const { long, number, turns, words } = looks(value);
  if (/^[0-9a-f]{32,}$/i.test(value)) return true;
  return long && ((number && turns >= 0.15 && words < 0.8) || (turns >= 0.25 && words < 0.6));
}

/** People choose passwords with a word and a number. A path or the name of a variable is none. */
const isPassword = (value: string) =>
  isSecret(value) ||
  (/\p{L}/u.test(value) &&
    /\d/.test(value) &&
    !/^(?:[.~]?[\\/]|[A-Za-z]:\\|[\w$]+(?:\.[\w$]+)+$)/.test(value));

/** The name and the password in front of a request, in base64. */
const isSignIn = (value: string) =>
  /^[\x20-\x7e]+:[\x20-\x7e]+$/.test(Buffer.from(value, 'base64').toString('utf8'));

/** How common keys begin. Others are found by their random signs, or by the name in front of them. */
const STARTS = [
  ...['sk-ant-', 'sk-(?=[\\w-]{0,60}\\d)', 'xai-', 'gsk_', 'hf_', 'gh[pousr]_', 'github_pat_'],
  ...[
    'glpat-',
    'npm_',
    'pypi-',
    'dckr_[a-z]+_',
    'do[opr]_v1_',
    'shp[a-z]{2}_',
    'xox[a-z]-',
    'xapp-',
  ],
  ...['SG\\.', '[rs]k_live_', 'GOCSPX-', 'AIza', 'lin_api_', 'ntn_', 'sbp_'],
  '(?:AKIA|ASIA)(?=[0-9A-Z]{16})',
].join('|');

/** What can stand between a name and its value: a colon, an equals sign, quotes, spaces, the end of a tag. */
const THEN = String.raw`[\w-]{0,20}[\s:=>"'\x60\\]{1,6}`;

// None of these may begin anew inside of what it has just read. In a long line without spaces, such as
// in a packed file, that would take hours.
const KEYS: { form: RegExp; isKey?: (value: string) => boolean; what?: string }[] = [
  { form: new RegExp(`(?<![A-Za-z0-9])(?:${STARTS})[\\w.-]{16,}`, 'g') },
  { form: /(?<![A-Za-z0-9])sk-ant-\w+/g },
  { form: /(?<![A-Za-z0-9])eyJ[\w-]{10,900}\.eyJ[\w-]{10,900}\.[\w-]{10,900}/g },
  { form: /(?<!sha\d+-[\w+/]{0,90})(?<![\w-])[\w-]{30,}/g, isKey },
  {
    form: new RegExp(
      `(?:secret|token|credential|bearer|key)${THEN}([\\w+/=.~!@#$%^&*|:-]{16,200})`,
      'gi',
    ),
    isKey: isSecret,
  },
  {
    form: new RegExp(
      `(?:passw(?:or)?d|pwd|passphrase)${THEN}([^\\s"'\`<>,;(){}[\\]\\\\]{8,200})`,
      'gi',
    ),
    isKey: isPassword,
    what: 'a password',
  },
  { form: /\bbasic\s{1,9}([\w+/]{8,400}={0,2})/gi, isKey: isSignIn, what: 'a password' },
  { form: /https:\/\/hooks\.slack\.com\/[\w/-]{20,}/g },
  { form: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY/g, what: 'a private key' },
  {
    form: /[a-z][a-z0-9+.-]{0,20}:\/\/[^\s:/@"'`<>{}$]*:[^\s/@"'`<>{}$]+@/gi,
    what: 'a password in an address',
  },
];

const MAIL = /(?<![\p{L}\p{N}_.+-])[\p{L}\p{N}_.+-]+@(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}/gu;

const FOLDER = /(?<![\\/])[\\/]+(Users|users|home)[\\/]+([^\\/\s"'`<>|:*?,;(){}[\]$%#&]+)/g;
/** Claude Code makes one name out of a path for the folder of a project. */
const JOINED = /(?<![A-Za-z0-9-])(?:[A-Za-z]-|-mnt-[a-z])?-(?:Users|home)-([^\\/\s"'`<>.-]+)/g;

const ENDS_PATH = ' \t\r\n"\'`<>|,;=()[]{}:';

/** Is this folder on a computer, and not a part of a project or a page on the web? */
function isOnComputer(text: string, index: number, folder: string): boolean {
  let from = index;
  while (from > 0 && index - from < 150 && !ENDS_PATH.includes(text.charAt(from - 1))) from--;
  const path = text.slice(from, index);
  const front = text.slice(Math.max(0, from - 10), from);
  if (/https?:$/i.test(front)) return false;
  // Without a capital letter, only behind a drive of Windows: C:\users, /c/users.
  if (folder === 'users')
    return path ? /(?:^|[\\/])[A-Za-z]$/.test(path) : /(?:^|[^A-Za-z])[A-Za-z]:$/.test(front);
  // A path of a project begins with the name of a folder. Everything else can lead out of it.
  return !/^[_*~]*[\p{L}\p{N}]/u.test(path);
}

/** The start is enough to find the place, and a log that others can read does not repeat the rest. */
const start = (text: string, length = 1) => `${Array.from(text).slice(0, length).join('')}…`;

/** Without what is a part of an earlier and longer one. */
function outer(places: Place[]): Place[] {
  let end = 0;
  return places
    .sort((a, b) => a.index - b.index || b.length - a.length)
    .filter(({ index, length }) => {
      if (index < end) return false;
      end = index + length;
      return true;
    });
}

const keysIn = (text: string): Place[] =>
  outer(
    KEYS.flatMap(({ form, isKey: isOne, what }) =>
      [...text.matchAll(form)]
        .filter((match) => !isOne || isOne(match[1] ?? match[0]))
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

function mailsIn(text: string): Place[] {
  return [...text.matchAll(MAIL)].flatMap(({ 0: all, index }) => {
    // Signs of Markdown, and the end of a sentence in front of it.
    const mail = all.replace(/^[_.+-]+/, '');
    if (mail.startsWith('@') || NOBODYS_MAIL.some((form) => form.test(mail))) return [];
    return [{ what: `a mail address (${start(mail)})`, index, length: all.length }];
  });
}

function homesIn(text: string): Place[] {
  const all = [
    ...[...text.matchAll(FOLDER)]
      .filter(({ 1: folder = '', index }) => isOnComputer(text, index, folder))
      .map(({ 0: path, 2: name = '', index }) => ({ path, name, index })),
    ...[...text.matchAll(JOINED)].map(({ 0: path, 1: name = '', index }) => ({
      path,
      name,
      index,
    })),
  ];
  return all.flatMap(({ path, name, index }) => {
    const person = name.replace(/^[_*~]+|[.!_*~]+$/g, '');
    if (!/[\p{L}\p{N}]/u.test(person) || NOBODYS_HOME.some((form) => form.test(person))) return [];
    return [{ what: `the home folder of a person (${start(person)})`, index, length: path.length }];
  });
}

const namesIn = (text: string, names: readonly Name[]): Place[] =>
  names.flatMap(({ line, form }) =>
    [...text.matchAll(form)].map(({ 0: { length }, index }) => ({
      what: `the name in line ${line} of your list`,
      index,
      length,
    })),
  );

const placesIn = (text: string, names: readonly Name[]): Place[] =>
  [...namesIn(text, names), ...keysIn(text), ...mailsIn(text), ...homesIn(text)].sort(
    (a, b) => a.index - b.index,
  );

function withLines(text: string, places: readonly Place[]): Hit[] {
  let [line, next] = [1, text.indexOf('\n')];
  return places.map(({ what, index }) => {
    for (; next !== -1 && next < index; next = text.indexOf('\n', next + 1)) line++;
    return { what, line };
  });
}

/** Everything private in a text, with its line. */
export function look(text: string, names: readonly Name[]): Hit[] {
  const [first = [], ...others] = readings(text).map((one) => withLines(one, placesIn(one, names)));
  // What only another reading shows is added, and nothing counts twice.
  for (const hit of others.flat())
    if (!first.some(({ what, line }) => what === hit.what && line === hit.line)) first.push(hit);
  return first;
}

/** Only the names from the list, for who wrote something. An address belongs to every commit. */
export const lookForNames = (text: string, names: readonly Name[]): string[] => [
  ...new Set(readings(text).flatMap((one) => namesIn(one, names).map(({ what }) => what))),
];

/** The text without what is private in it, for a message that can be pasted somewhere. */
export function hide(text: string, names: readonly Name[]): string {
  for (const one of readings(text).reverse()) {
    const places = placesIn(one, names);
    if (!places.length) continue;
    let [shown, from] = ['', 0];
    for (const { index, length } of places) {
      if (index >= from) shown += one.slice(from, index) + start(one.slice(index));
      from = Math.max(from, index + length);
    }
    return shown + one.slice(from);
  }
  return text;
}
