// Random files, a random commit and random failures. What a check prints of the files is never shown, and what the
// commit has always is.
import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { privateKeyOf } from '../../test/private-key.js';
import { random } from '../../test/random.js';
import { hiding } from './hide.js';

type Random = ReturnType<typeof random>;

const many = <One>(r: Random, most: number, make: () => One): One[] =>
  Array.from({ length: 1 + r.whole(most) }, make);
const signs = (r: Random, from: string, length: number) =>
  Array.from({ length }, () => r.pick(Array.from(from))).join('');

const isInWord = (text: string, index: number) =>
  /^[\p{L}\p{N}]{2}$/u.test(text.slice(Math.max(0, index - 1), index + 1)) && index > 0;

/** Where a text has this part, as often as it does. */
function* placesOf(text: string, part: string): Generator<number> {
  for (let at = text.indexOf(part); at >= 0; at = text.indexOf(part, at + 1)) yield at;
}
const wordAt = (text: string, index: number) =>
  (/[\p{L}\p{N}]*$/u.exec(text.slice(0, index))?.[0] ?? '') +
  (/^[\p{L}\p{N}]*/u.exec(text.slice(index))?.[0] ?? '');

/** In the place of everything that is hidden. No file and no secret has this sign. */
const HIDDEN = '\0';

/** A part of a file, and if words begin and end with it there. */
interface Part {
  text: string;
  isBegin: boolean;
  isEnd: boolean;
}

/** The rule in the simplest words, and far too slow for a real file. */
class Model {
  readonly #parts: Part[];
  /** Words of the commit that are longer than what stands in them of the file. */
  readonly #words = new Set<string>();

  constructor(file: readonly string[], commit: readonly string[]) {
    const all = new Map<string, Part>();
    for (const line of file)
      for (let start = 0; start < line.length; start++)
        for (let end = start + 4; end <= line.length; end++) {
          const text = line.slice(start, end);
          const [isBegin, isEnd] = [!isInWord(line, start), !isInWord(line, end)];
          if (text.trim() === text)
            all.set(JSON.stringify([text, isBegin, isEnd]), { text, isBegin, isEnd });
        }
    for (const line of commit)
      for (const part of all.values())
        for (const { inside } of this.#in(line, part))
          for (const word of inside) this.#words.add(word);
    const isOpen = ({ text, isBegin, isEnd }: Part) =>
      commit.some((line) =>
        [...placesOf(line, text)].some(
          (at) => !(isBegin && isInWord(line, at)) && !(isEnd && isInWord(line, at + text.length)),
        ),
      );
    this.#parts = [...all.values()].filter((part) => !isOpen(part));
  }

  /** It begins and ends where a word does, in the file or here. */
  *#in(line: string, { text, isBegin, isEnd }: Part) {
    for (const start of placesOf(line, text)) {
      const end = start + text.length;
      const [isAfter, isBefore] = [isInWord(line, start), isInWord(line, end)];
      if ((isAfter && !isBegin) || (isBefore && !isEnd)) continue;
      const inside = [...(isAfter ? [start] : []), ...(isBefore ? [end] : [])];
      yield { start, end, inside: inside.map((at) => wordAt(line, at)) };
    }
  }

  /** What may be left of a line. */
  hide(line: string): string {
    const hidden = new Set<number>();
    for (const part of this.#parts)
      for (const { start, end, inside } of this.#in(line, part))
        if (!inside.some((word) => this.#words.has(word)))
          for (let i = start; i < end; i++) hidden.add(i);
    return Array.from({ length: line.length }, (_, i) => (hidden.has(i) ? HIDDEN : (line[i] ?? '')))
      .join('')
      .replace(/\0+/g, HIDDEN);
  }
}

const withoutPlaces = (line: string) => line.replace(/\[secret[^\]]*\]/g, HIDDEN);

/** Few words that are parts of each other, so that the same parts come again and again. */
const PIECES = [
  ...['a', 'ab', 'abc', 'bc', 'shop', 'pass', 'password', 'word', '1', '12', '123', 'passa'],
  ...['=', ':', '-', '-', '/', '.', '"', "'", ' ', ' ', ', ', '://', '@', '!$', '--', '_'],
];

function liveByTheModel(seed: number): void {
  const r = random(seed);
  const line = (most: number) => many(r, most, () => r.pick(PIECES)).join('');
  const file = many(r, 4, () => line(9));
  /** Something else, mixed with parts of the file. */
  const mixed = () =>
    many(r, 4, () => {
      const one = r.pick(file);
      const start = r.whole(one.length);
      return r.whole(2) ? line(3) : one.slice(start, start + 1 + r.whole(one.length));
    }).join('');
  const commit = many(r, 4, mixed);
  const hide = hiding(
    [{ from: 'x', text: file.join('\n'), isFile: true }],
    [],
    [commit.join('\n')],
  );
  const model = new Model(file, commit);
  for (const printed of [...file, ...commit, ...many(r, 9, mixed)])
    expect(
      withoutPlaces(hide(printed)),
      `seed ${seed}: ${JSON.stringify({ printed, file, commit })}`,
    ).toBe(model.hide(printed));
  for (const one of commit) expect(hide(one), `seed ${seed}`).toBe(one);
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const SECRETS: ((r: Random) => string)[] = [
  (r) => signs(r, LETTERS, 4 + r.whole(40)),
  (r) => signs(r, `${LETTERS}äöüßéñ`, 4 + r.whole(20)),
  (r) => signs(r, `${LETTERS}-_.!$*+~^/@:;,#%&=?"'<>()[]{}|\\ `, 4 + r.whole(20)),
  (r) => signs(r, '-_.!$*+~^/@:;,#%&=?"\'<>()[]{}|\\', 4 + r.whole(9)),
  (r) =>
    r.pick(['test', 'postgres', 'root', 'shop_test', 'development', '4711', 'größe', '計画です']),
  (r) =>
    many(r, 5, () => r.pick(['correct', 'horse', 'the', 'shop', 'a', '1'])).join(
      r.pick(['-', ' ', '_']),
    ),
];

type Form = (word: string) => string;
const inXml = (word: string) =>
  word.replace(/[&<>"']/g, (sign) => `&#${sign.codePointAt(0) ?? 0};`);
/** How a file can have it. Nothing knows these forms. */
const FILES: Form[] = [
  (word) => `DB_PASSWORD=${word}`,
  (word) => `# SHOP_THING_2 = ${word}`,
  (word) => `export A='${word}' # mine`,
  (word) => `URL=x://me:${encodeURIComponent(word)}@localhost:5433/shop?ssl=on`,
  (word) => `DB=Server=x;User Id=me;Password=${word};Encrypt=true`,
  (word) => JSON.stringify({ db: { users: [word, 'x'] }, port: 1 }),
  (word) => JSON.stringify({ list: [{ value: word }] }, null, 2),
  (word) => `CONFIG=${JSON.stringify(JSON.stringify({ db: { password: word } }))}`,
  (word) => `  password: |-\n    ${word}\n  port: 1`,
  (word) => `machine example.com login me password ${word}`,
  (word) => `<add name="shop" thing="${inXml(word)}"/>`,
  (word) => word,
];
/** What a check can print. */
const PRINTED: Form[] = [
  (word) => word,
  (word) => `{ user: 'me', thing: '${word}' }`,
  (word) => JSON.stringify({ db: { password: word } }),
  (word) => JSON.stringify({ text: JSON.stringify({ list: [word] }) }),
  (word) => `could not connect to y://me:${encodeURIComponent(word)}@localhost/shop`,
  (word) => `mysql -uroot -p${word} --verbose`,
  (word) => `FAIL src/${word}.test.ts > the ${word} works`,
  (word) => `<password>${inXml(word)}</password>`,
  (word) => inspect({ word }, { breakLength: Infinity }),
  (word) => `x${word}y`,
];

/** What is left of it when a program cuts it, breaks the line in it, or writes it in an encoding that nobody expects. */
const LOST: ((word: string, r: Random) => string)[] = [
  (word, r) => `expected 'x://me:${word.slice(0, r.whole(word.length + 1))}…' to include 'y'`,
  (word, r) => `...${word.slice(r.whole(word.length + 1))}' is wrong`,
  (word, r) => {
    const at = r.whole(word.length + 1);
    return `>> ${word.slice(0, at)}\n${word.slice(at)} <<`;
  },
  (word) => Buffer.from(`login with ${word} failed`, 'latin1').toString(),
  (word) => Buffer.from(`login with ${word} failed`, 'utf16le').toString().replaceAll('\0', ''),
  (word) => Buffer.from(Buffer.from(`login with ${word} failed`).toString('latin1')).toString(),
];

const ofAddress = (code: string) => {
  try {
    return decodeURIComponent(code);
  } catch {
    return code;
  }
};
/** Whatever programs write, as they mean it. */
function meaningsOf(line: string): string[] {
  const all = [line];
  for (let i = 0; i < 4; i++) {
    const last = all.at(-1) ?? '';
    all.push(last.replace(/\\(.)/g, (_, sign: string) => (sign === 'n' ? '\n' : sign)));
    all.push(last.replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code))));
    all.push(last.replace(/(?:%[\dA-F]{2})+/g, ofAddress));
  }
  return all;
}

function liveOfSecrets(seed: number): void {
  const r = random(seed);
  const secrets = many(r, 4, () => r.pick(SECRETS)(r).trim()).filter((one) => one.length >= 4);
  const text = secrets
    .map((word) => r.pick(FILES)(word))
    .join('\n')
    .replaceAll('\n', r.pick(['\n', '\r\n']));
  // Some of the same words, and lines with signs that are written in another way.
  const commit = many(r, 6, () =>
    r.pick([
      () =>
        `The ${r.pick(['shop', 'root', 'horse', 'password'])} of ${r.pick(['test', '計画です'])}`,
      () =>
        `const a = ${JSON.stringify(`first\n${r.pick(secrets.length ? secrets : ['x']).slice(0, 3)}`)};`,
      () =>
        `see https://example.com/?a=${encodeURIComponent('a b/c')} &amp; "${r.pick(['me', 'x'])}"`,
    ])(),
  );
  const isFile = r.whole(2) === 1;
  const hide = hiding([{ from: 'shop', text, isFile }], [], [commit.join('\n')]);
  // Nobody can tell if a backslash belongs to a value or only to the way of writing it, so it does not count.
  const plain = (text: string) => text.replaceAll('\\', '');
  const open = plain(commit.flatMap(meaningsOf).join('\n'));
  for (const secret of secrets) {
    const parts = new Set<string>();
    for (let start = 0; start < secret.length; start++)
      for (let end = start + 4; end <= secret.length; end++) {
        const part = secret.slice(start, end);
        if (part.trim() === part && !open.includes(plain(part))) parts.add(part);
      }
    for (const print of [...PRINTED, ...LOST]) {
      const printed = print(secret, r);
      const lines = printed.split('\n').map(hide);
      // No part of it may be left, unless the commit has that one too.
      const left = lines.flatMap((line) => meaningsOf(withoutPlaces(line))).join('\n');
      const own = print('', r);
      for (const part of parts)
        if (left.includes(part) && !own.includes(part))
          throw new Error(
            `seed ${seed}: ${part} is left in\n${lines.join('\n')}\nwhich was\n${printed}\nwith\n${text}\nand the commit\n${commit.join('\n')}`,
          );
    }
  }
  for (const line of commit) expect(hide(line), `seed ${seed} with\n${text}`).toBe(line);
}

/** What can stand around a private key in a file. */
const KEY_FILES: Form[] = [
  (key) => key,
  (key) => key.replaceAll('\n', '\r\n'),
  (key) => JSON.stringify({ private_key: key, port: 1 }),
  (key) => JSON.stringify({ google: JSON.stringify({ private_key: key }) }),
  (key) => `SIGNING="${key.replaceAll('\n', String.raw`\n`)}"`,
  (key) => `signing: |\n${key.replaceAll(/^(?=.)/gm, '  ')}port: 1`,
];
const KEY_PRINTED: Form[] = [
  (key) => key,
  (key) => JSON.stringify({ key }),
  (key) => JSON.stringify({ text: JSON.stringify({ key }) }),
  (key) => inspect({ key }),
];

/** Of a private key, no sign of any line may be left. */
function liveOfKey(seed: number): void {
  const r = random(seed);
  const BASE64 = `${LETTERS}+/`;
  const lines = [
    ...many(r, 4, () => signs(r, BASE64, 64)),
    signs(r, BASE64, 4 * r.whole(12)) + r.pick(['ab==', 'abc=', '+/a=', 'abcd']),
  ];
  const text = r.pick(KEY_FILES)(privateKeyOf(lines));
  const hide = hiding([{ from: '.env', text, isFile: true }], [], []);
  for (const print of KEY_PRINTED) {
    const clean = print(privateKeyOf(lines)).split('\n').map(hide).join('\n');
    const left = withoutPlaces(clean).replace(/\bkey\b|\btext\b|\\+n|\0n?|' \+$/gm, '');
    if (!/^[\s"'{}:\\]*$/.test(left))
      throw new Error(`seed ${seed}: ${left} is left in\n${clean}\nwith\n${text}`);
  }
}

const COUNT = Number(process.env.LIVES ?? 300);
const FIRST = Number(process.env.SEED ?? Math.floor(Math.random() * 1e9));

describe('What the person passes on stays hidden, and what the commit has stays readable', () => {
  it('exactly as the rule says', () => {
    for (let i = 0; i < COUNT; i++) liveByTheModel(FIRST + i);
  });

  it('in every kind of file, and in everything that a check prints', () => {
    for (let i = 0; i < COUNT; i++) liveOfSecrets(FIRST + i);
  });

  it('also each line of a private key', () => {
    for (let i = 0; i < COUNT; i++) liveOfKey(FIRST + i);
  });
});
