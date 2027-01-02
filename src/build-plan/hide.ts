// Hides what the person passes on to a check, wherever the check prints it.
//
// There is one rule, and it does not ask what something looks like, which name it has or where it stands: every part of
// the files and variables of the person is hidden, unless the last commit has it too. Whoever has the code can read
// that there, so it is no secret here. What the person has named under "secrets" is hidden in any case.
import type { Named } from './named.js';
import { asWritten, Parts, type Found, type Line, type Reading } from './parts.js';
import { readingsOf } from './readings.js';

/** One text of the person, and how it is named in the place of what is hidden. */
export interface Passed {
  from: string;
  text: string;
  /** Of a file, the line is named too, so that the person can look it up. */
  isFile: boolean;
}

type Find = (reading: Reading) => Found[];

/** Takes everything out of a line that one of these finds in it. What overlaps is one piece. */
const without =
  (...finds: Find[]) =>
  (line: string): string => {
    const found = readingsOf(line)
      .flatMap((reading) => finds.flatMap((find) => find(reading)))
      .sort((a, b) => a.start - b.start);
    const pieces: Found[] = [];
    let longest = 0;
    for (const { start, end, place } of found) {
      const last = pieces.at(-1);
      if (!last || start > last.end) {
        pieces.push({ start, end, place });
        longest = end - start;
        continue;
      }
      last.end = Math.max(last.end, end);
      if (end - start <= longest) continue;
      longest = end - start;
      last.place = place;
    }
    let clean = '';
    let done = 0;
    for (const { start, end, place } of pieces) {
      clean += `${line.slice(done, start)}[${place}]`;
      done = end;
    }
    return clean + line.slice(done);
  };

/**
 * The values of these variables, also short ones and inside of a word. Two of them can begin alike, so all of them are
 * kept, and the longest that fits counts. Each place of a line is looked at once, however many values there are.
 */
function findNamed(named: readonly Named[]): Find {
  /** All values by what each has at least, the longest first, and how long that is by its first sign. */
  const all = new Map<string, Map<string, string>>();
  const lengths = new Map<string, Set<number>>();
  for (const { name, text, least } of [...named].sort((a, b) => b.text.length - a.text.length)) {
    const first = text.slice(0, least);
    const alike = all.get(first) ?? new Map<string, string>();
    if (!alike.has(text)) alike.set(text, name);
    all.set(first, alike);
    const sign = text.charAt(0);
    lengths.set(sign, (lengths.get(sign) ?? new Set()).add(least));
  }
  return ({ text, written }) => {
    const found: Found[] = [];
    /** Up to here, all is hidden already. What begins before only matters when it goes on behind it. */
    let end = 0;
    for (let at = 0; end < text.length && at < text.length; at++)
      for (const least of lengths.get(text.charAt(at)) ?? []) {
        let name: string | undefined;
        for (const [value, one] of all.get(text.slice(at, at + least)) ?? []) {
          // The others are shorter still.
          if (at + value.length <= end) break;
          if (end - at > least && value[end - at] !== text[end]) continue;
          let same = least;
          while (same < value.length && text[at + same] === value[same]) same++;
          if (at + same <= end) continue;
          end = at + same;
          name = one;
        }
        if (name === undefined) continue;
        const trimmed = text.slice(at, end).trimEnd().length;
        found.push({ ...asWritten(written, at, at + trimmed), place: `secret ${name}` });
      }
    return found;
  };
}

/** How a program sends the name of a user and a password. Nobody else writes ":" in this way. */
const BASIC = /\bBasic\s+([A-Za-z\d+/]{4,}={0,2})(?![A-Za-z\d+/=])/dgi;
const findBasic: Find = ({ text, written }) =>
  [...text.matchAll(BASIC)].flatMap(({ 1: code = '', indices }) => {
    const [start, end] = indices?.[1] ?? [0, 0];
    return /^[^:\ufffd]*:[^\ufffd]*$/.test(Buffer.from(code, 'base64').toString())
      ? [{ ...asWritten(written, start, end), place: 'secret' }]
      : [];
  });

/** Gives back what takes only these values out of a text. */
export const hidingNamed = (named: readonly Named[]) => without(findNamed(named));

/**
 * Gives back what hides, in one line without colors, all that a check got from the person. `commit` has the texts of the
 * last commit and the names of its files.
 */
export function hiding(
  passed: readonly Passed[],
  named: readonly Named[],
  commit: Iterable<string>,
): (line: string) => string {
  const lines = passed.flatMap(({ from, text, isFile }) =>
    text.split('\n').flatMap((line, i): Line[] => {
      const place = isFile ? `secret in ${from}, line ${i + 1}` : `secret ${from}`;
      return readingsOf(line).map((reading) => ({ ...reading, place }));
    }),
  );
  const parts = new Parts(lines);
  // Nothing has to be read when there is nothing to hide.
  for (const text of lines.length ? commit : []) {
    parts.open({ text });
    for (const line of text.split('\n'))
      for (const reading of readingsOf(line).slice(1)) parts.open(reading);
  }
  return without(findNamed(named), findBasic, (reading) => parts.in(reading));
}
