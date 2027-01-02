// The ways to read a text. Programs write the same sign in many forms, such as "\u00fc", "%C3%BC" or "&#252;". The files
// of the person, the commit and what a check prints are all read in the same ways, so it does not matter who writes what
// how.
import type { Reading } from './parts.js';

/** What stands behind a backslash for a sign that nobody sees. */
const UNSEEN: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };
const IN_XML: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const signOf = (code = '') => String.fromCodePoint(parseInt(code, 16));

/** One way in which programs write a sign that would mean something else to them, or that not everybody can show. */
interface Way {
  /** No line without this sign has one. */
  sign: string;
  pattern: RegExp;
  /** Throws when there is no such sign. */
  meaning: (found: RegExpMatchArray) => string;
}

const WAYS: readonly Way[] = [
  {
    // In JSON, and in the texts of most languages. Inside of each other, they double the backslashes.
    sign: '\\',
    pattern: /\\+(?:u([\da-fA-F]{4})|x([\da-fA-F]{2})|([nrtbf]))?/g,
    meaning: ([, long, short, unseen]) =>
      unseen === undefined
        ? (long ?? short)
          ? signOf(long ?? short)
          : ''
        : (UNSEEN[unseen] ?? ''),
  },
  {
    // In an address, where a letter of another script takes several of these
    sign: '%',
    pattern:
      /%(?:[0-7][\da-f]|[cd][\da-f]%[89ab][\da-f]|e[\da-f](?:%[89ab][\da-f]){2}|f[0-7](?:%[89ab][\da-f]){3})/gi,
    meaning: ([code]) => decodeURIComponent(code),
  },
  {
    // In XML
    sign: '&',
    pattern: /&(?:(amp|lt|gt|quot|apos)|#(\d{1,7})|#x([\da-f]{1,6}));/gi,
    meaning: ([all, name, decimal, hex]) => {
      if (name !== undefined) return IN_XML[name] ?? all;
      return decimal === undefined ? signOf(hex) : String.fromCodePoint(Number(decimal));
    },
  },
];

function replaced({ text, written }: Reading, pattern: RegExp, meaning: Way['meaning']): Reading {
  const parts: string[] = [];
  const [begins, ends]: [number[], number[]] = [[], []];
  const beginOf = (i: number) => written?.begins[i] ?? i;
  const endOf = (i: number) => written?.ends[i] ?? i + 1;
  let done = 0;
  const copy = (end: number) => {
    parts.push(text.slice(done, end));
    for (let i = done; i < end; i++) {
      begins.push(beginOf(i));
      ends.push(endOf(i));
    }
    done = end;
  };
  for (const found of text.matchAll(pattern)) {
    let sign: string;
    try {
      sign = meaning(found);
    } catch {
      continue;
    }
    copy(found.index);
    parts.push(sign);
    const next = done + found[0].length;
    // Some signs count as two.
    begins.push(...Array<number>(sign.length).fill(beginOf(done)));
    ends.push(...Array<number>(sign.length).fill(endOf(next - 1)));
    done = next;
  }
  copy(text.length);
  begins.push(beginOf(done));
  return { text: parts.join(''), written: { begins, ends } };
}

/** Nobody writes one of these ways in another one any deeper. */
const DEEPEST = 8;
/** Every sign that an older encoding could lose. */
const LOSABLE = /[\u0080-\uffff]+/g;

/**
 * The three ways to read a text: as it is written, in plain, and in plain without the letters that an older encoding
 * loses, because nobody knows which or how many were lost. In plain, nothing is written for JSON, an address or XML any
 * more. There are never more than three, whatever is written inside of what.
 */
export function readingsOf(text: string): Reading[] {
  const all: Reading[] = [{ text }];
  let plain: Reading = { text };
  for (let i = 0; i < DEEPEST; i++) {
    const before = plain.text;
    for (const { sign, pattern, meaning } of WAYS)
      if (plain.text.includes(sign)) plain = replaced(plain, pattern, meaning);
    if (plain.text === before) break;
  }
  if (plain.text !== text) all.push(plain);
  if (/[\u0080-\uffff]/.test(plain.text)) all.push(replaced(plain, LOSABLE, () => '\ufffd'));
  return all;
}
