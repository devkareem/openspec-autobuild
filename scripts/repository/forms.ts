// What counts as private in a text: names from the owner's list, keys, mail addresses and home folders.
//
// Each has one plain rule that errs on the side of finding too much. A finding too much costs a person a
// minute. A missed one cannot be taken back. No rule looks at the signs around it, because anything can
// stand there, and no rule knows how a text was written. That is the matter of readings.ts alone.
import { plain, readings } from './readings.ts';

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
  const form = words.join('').length > 1 ? words.join('[^\\p{L}\\p{N}]*') : escaped(plain(name));
  return new RegExp(form, 'giu');
}

const isBetween = (one: string, first: string, last: string) => one >= first && one <= last;
const kind = (one: string) =>
  isBetween(one, '0', '9') ? 0 : isBetween(one, 'A', 'Z') ? 1 : isBetween(one, 'a', 'z') ? 2 : 3;

/**
 * How little a text looks like typed by a person: how often numbers, small and capital letters and other
 * signs take turns, and how much of it is words. Signs that are common in names and paths do not count.
 * The limits below come from random values and from real code of others.
 */
function looks(text: string) {
  const signs = text.replace(/[-_./:\\\s]/g, '');
  let turns = 0;
  for (let index = 1; index < signs.length; index++)
    if (kind(signs.charAt(index)) !== kind(signs.charAt(index - 1))) turns++;
  const words = (signs.match(/[A-Z]?[a-z]{3,}/g) ?? []).join('').length;
  return {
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

/** Names with dots between them, as code has them: settings.password. */
const isDotted = (value: string) => /^[\w$]+(?:\.[\w$]+)+$/.test(value);

/** The name in front of it says that it is a secret. In 1 of 200 random values with 20 signs, this errs. */
function isSecret(value: string): boolean {
  // One sign less than the guide says, because the first one can look like the "=" in front of it.
  if (value.length < 15) return false;
  const { number, turns, words } = looks(value);
  return number
    ? turns >= 0.15 && words < 0.8
    : value.length > 15 && turns >= 0.25 && words < 0.6 && !isDotted(value);
}

/** People choose passwords with a word and a number. A path or the name of a variable is none. */
const isPassword = (value: string) =>
  isSecret(value) ||
  (value.length >= 8 &&
    /\p{L}/u.test(value) &&
    /\d/.test(value) &&
    !isDotted(value) &&
    !/^(?:\.{0,2}|~|[A-Za-z]:)[\\/][\w.@+\\/-]*$/.test(value));

/** The name and the password in front of a request, in base64. */
const isSignIn = (value: string) =>
  /^[\x20-\x7e]+:[\x20-\x7e]+$/.test(Buffer.from(value, 'base64').toString('utf8'));

/** How common keys begin. Others are found by their random signs, or by the name in front of them. */
const STARTS = [
  ...['sk-ant-', 'sk-(?=[\\w-]{0,60}\\d)', 'xai-', 'gsk_', 'hf_', 'gh[pousr]_', 'github_pat_'],
  ...[
    'glpat-',
    // Not a setting of npm, such as npm_config_registry.
    'npm_(?!config_)',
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

/** What names a secret, also as a part of a longer name. CONTRIBUTING.md has the same words, and a test compares them. */
export const WORDS = {
  key: ['key', 'token', 'secret', 'credential', 'bearer', 'authorization', 'auth', 'salt'],
  password: ['password', 'passwd', 'passwort', 'passphrase', 'passcode', 'pwd', 'pass', 'pw'],
};

/** The rest of the name and its quote. Some files have name="…" value="…", or the same in two lines. */
const REST = String.raw`[\w-]{0,20}[\\"'\x60]{0,9}(?:[\s,]{0,20}[\\"'\x60]{0,9}value[\\"'\x60]{0,9})?`;
/**
 * The sign between a name and its value. The value is in the same line, or in quotes in the next one. Else an
 * empty password would have the next setting as its value.
 */
const SIGN = String.raw`[^\S\n]{0,9}(?:[:=]=?=?>?|>|,(?=\s{0,30}["'\x60]))(?:\s{0,30}(?=\\{0,8}["'\x60])|[^\S\n]{0,9})`;

/** These are also words of a sentence or a part of others, such as "passed", so there has to be a sign. */
const SHORT = /^(?:pass|pw|auth)$/;
const behind = (words: readonly string[]) =>
  new RegExp(
    `(?:${words.map((word) => (SHORT.test(word) ? `${word}(?![a-z])(?:(?=${REST}${SIGN})|(?<=-[\\w-]{0,30}${word}))` : word)).join('|')})` +
      `(?<rest>${REST})(?:(?<sign>${SIGN})|(?<=[\\w-])[^\\S\\n]{1,9})(?<open>\\\\{0,8}["'\x60])?`,
    'gi',
  );

/** ${NAME}, {{ name }}, <your password> and the like stand for a value that is somewhere else. */
const isPlaceholder = (value: string) =>
  /^(?:<.*>|\[.*\]|\{.*\}|%\w+%|\$\(.*)$|[$#]\{|\{\{/.test(value);

/** As code goes on behind a name: read(2), list[1], other.name; or the form of a text between two "/". */
const isCode = (value: string) =>
  /^[\w$.?!]*[([{<](?:.*[)\]}>])?[!,;"'`]*$|^[\w$.]+[([][^()[\]]*[)\]]\.|^[\w$.]+["'`]*[,;][,;"'`]*$|^\/.*[\\^$|()[\]].*\/[a-z]*(?:$|[.,;)])/.test(
    value,
  );

/** Up to this text, or to the next space. A sign with a backslash in front of it does not count. */
const upTo = (text: string, end: string) =>
  new RegExp(`^\\S*?(?=(?<!\\\\)${escaped(end)}|\\s|$)`).exec(text)?.[0] ?? '';

/**
 * The value behind a name. It ends where the sign says that begins it: a quote in front of the value or of the
 * name, a tag, or the ";" or "&" of a list. Without any, every sign can belong to it when it fills the rest of its
 * line, as in a file of settings. Else it ends at a bracket or a comma, because code goes on there.
 */
function valueOf({ 0: { length }, index, groups = {} }: RegExpExecArray, text: string): string {
  const after = text.slice(index + length, index + length + 200);
  const { rest = '', sign = '', open } = groups;
  const front = text.slice(Math.max(0, index - 200), index);
  // As in set('…', '…'), and not in a list of words.
  if (sign.startsWith(',') && !/\(\s*["'`][\w.-]*$/.test(front)) return '';
  if (open) return upTo(after, open);
  if (sign.trim() === '>') return upTo(after, '</');
  const [, quote, list] = /(?:(["'`])[\w.-]{0,40}|([;?&])[\w-]{0,40})$/.exec(front) ?? [];
  // A link writes most other signs as a code. A bracket or a quote in it can also be the end of the link.
  if (/[?&]/.test(list ?? ''))
    return /^(?:[^\s&"'`<>()[\]]|[()'](?=[\w%!*()'~.-]))*/.exec(after)?.[0] ?? '';
  const begun = /["'`]/.test(rest) ? undefined : (quote ?? list);
  const isLine = !/[({[,;]/.test(front.slice(front.lastIndexOf('\n') + 1));
  const whole = begun ? upTo(after, begun) : isLine && /^\S+(?=[^\S\n]*(?:\n|$))/.exec(after)?.[0];
  if (whole && !isCode(whole)) return whole;
  const [first = ''] = /^[^\s"'`<>,;(){}[\]\\]*/.exec(after) ?? [];
  // The name of something that is called.
  return isDotted(first) && after.charAt(first.length) === '(' ? '' : first;
}

// None of these may begin anew inside of what it has just read. In a long line without spaces, such as
// in a packed file, that would take hours.
const KEYS: { form: RegExp; isKey?: (value: string) => boolean; what?: string }[] = [
  { form: new RegExp(`(?<![A-Za-z0-9])(?:${STARTS})[\\w.-]{16,}`, 'g') },
  { form: /(?<![A-Za-z0-9])sk-ant-\w+/g },
  { form: /(?<![A-Za-z0-9])eyJ[\w-]{10,900}\.eyJ[\w-]{10,900}\.[\w-]{10,900}/g },
  { form: /(?<!sha\d+-[\w+/]{0,90})(?<![\w-])[\w-]{30,}/g, isKey },
  { form: /\bbasic\s{1,9}([\w+/]{8,400}={0,2})/gi, isKey: isSignIn, what: 'a password' },
  { form: /https:\/\/hooks\.slack\.com\/[\w/-]{20,}/g },
  { form: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY/g, what: 'a private key' },
  {
    form: /[a-z][a-z0-9+.-]{0,20}:\/\/[^\s:/@"'`<>{}$]*:[^\s/@"'`<>{}$]+@/gi,
    what: 'a password in an address',
  },
];

const NAMED: { form: RegExp; isOne: (value: string) => boolean; what?: string }[] = [
  { form: behind(WORDS.key), isOne: isSecret },
  { form: behind(WORDS.password), isOne: isPassword, what: 'a password' },
];

const MAIL = /(?<![\p{L}\p{N}_.+-])[\p{L}\p{N}_.+-]+@(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}/gu;

const FOLDER = /(?<![\\/])[\\/]+(Users|users|home)[\\/]+([^\\/\s"'`<>|:*?,;(){}[\]$%#&]+)/g;
/** Claude Code makes one name out of a path for the folder of a project. */
const JOINED = /(?<![A-Za-z0-9-])(?:[A-Za-z]-|-mnt-[a-z])?-(?:Users|home)-([^\\/\s"'`<>.-]+)/g;

const ENDS_PATH = ' \t\r\n"\'`<>|,;=()[]{}:';

/** Is this folder on a computer, and not a part of a project or a page on the web? */
function isOnComputer(text: string, index: number, folder: string): boolean {
  let from = index;
  while (index - from < 150 && !ENDS_PATH.includes(text.charAt(from - 1))) from--;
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

/** What is found by its own form, and what is found by the name in front of it. */
const keysIn = (text: string): Place[] =>
  outer([
    ...KEYS.flatMap(({ form, isKey: isOne, what }) =>
      [...text.matchAll(form)]
        .filter((match) => !isOne || isOne(match[1] ?? match[0]))
        .map(({ 0: all, 1: value = all, index }) => ({
          what: what ?? `a key (${start(value, 4)})`,
          index: index + all.length - value.length,
          length: value.length,
        })),
    ),
    ...NAMED.flatMap(({ form, isOne, what }) =>
      [...text.matchAll(form)].flatMap((match) => {
        const value = valueOf(match, text);
        if (isPlaceholder(value) || !isOne(value)) return [];
        const index = match.index + match[0].length;
        return [{ what: what ?? `a key (${start(value, 4)})`, index, length: value.length }];
      }),
    ),
  ]);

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
