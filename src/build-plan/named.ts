// Finds the values of what the person has named under "secrets", in files of any form.
//
// Nobody can tell for certain what a value is in a file whose form nobody knows. So every place in which a name stands
// counts as unclear, until its own form proves what the value is, such as PIN=123 or "PIN": "123". That another place
// of the same name is clear proves nothing. The person is told about all that stay unclear, with their lines.
//
// What stands right behind a name is hidden in any case. That is more than the value when a note follows, and less when
// only the name of something else stands there. So it is a help, and no proof.
import { isScalar, parseAllDocuments, visit, type Scalar } from 'yaml';
import { readingsOf } from './readings.js';

/** A value of a name under "secrets", in one of the ways to read it. */
export interface Named {
  name: string;
  text: string;
  /**
   * So many signs are the value at least. What follows can be a note, another variable, or a part of it too. So that is
   * hidden for as long as the output has the same.
   */
  least: number;
}

/** What a text says about the names. */
export interface Names {
  named: readonly Named[];
  /** The places in which a name stands, and nobody can tell its value for certain. */
  unclear: readonly { name: string; line: number }[];
}

const HAS_WORD = /[\p{L}\p{N}]/u;
const TO_WORD = /^[^\p{L}\p{N}]*[\p{L}\p{N}]+/u;

/** A value, as a whole and line by line. */
export function valueOf(name: string, value: string): Named[] {
  const whole = value.trim();
  const lines = whole.includes('\n') ? whole.split('\n') : [];
  return [whole, ...lines].flatMap((line) =>
    readingsOf(line).flatMap((reading) => {
      const text = reading.text.trim();
      // Every program prints a line that is only a bracket, or a sign that stands for a lost letter.
      const isValue = text && (text === whole || HAS_WORD.test(text));
      return isValue ? { name, text, least: text.length } : [];
    }),
  );
}

/** What has to stand between a name and its value. */
const SIGN = /^(["'`\])]*)([ \t]*)(:=|=>|=(?!=)|:)([ \t]*)/;
const QUOTED = /^("""|'''|["'`])((?:\\[^]|(?!\1)[^])*)\1/;
/** The first piece of a value without quotes. Each of these signs can stand behind it, or be in it. */
const FIRST = /^[^\s;,&|#<>]+/;
/** What can follow a whole value, in every kind of file. Anything else can be a part of it, such as "a" + b. */
const CLOSED = /^[ \t\r]*(?:\n(?!\s*["'`+.|&?])|$|[;,)\]}>#]|\/[/>])/;
/** A number that every program prints as it is written, unlike 0123 or 1.50. */
const NUMBER = /^(?:0|[1-9]\d{0,14})$/;
/** What a program puts something else in the place of, such as ${BASE} or %BASE%. */
const REFERS = /\$[\w{(]|#\{|\{\{|<%|%\w+%|%\(/;
/** A word without quotes that has any of these is not always what it looks like. */
const SPECIAL = /["'`()[\]{}\\$]|%\w+%|(?:^|:)~/;

/** What stands behind one place of a name. */
interface Behind {
  named: Named[];
  /** Its value is certain: this one, or none at all. */
  isClear: boolean;
  /** It was in quotes, so no other way to read it knows better where it ends. */
  isQuoted?: boolean;
}

/** What stands behind a name. Undefined when nothing there says that a value follows. */
function behind(name: string, text: string, isIndented: boolean): Behind | undefined {
  const [all, closing, before, operator, after] = SIGN.exec(text) ?? [];
  if (all === undefined) return undefined;
  const from = text.slice(all.length);
  // Commands and settings files write it like this. In a program, the word behind it would be the name of something else.
  const isDirect = operator === '=' && !closing && !before && !after && !isIndented;

  const quoted = QUOTED.exec(from);
  if (quoted) {
    const [{ length }, , value = ''] = quoted;
    const next = from.slice(length);
    const isClosed = CLOSED.test(next) || (isDirect && /^\s/.test(next));
    // For some programs, a value ends at the first quote, also behind a backslash.
    const isClear = isClosed && !REFERS.test(value) && !/\\["'`]/.test(value);
    const named = [...valueOf(name, value), ...breaksIn(name, value)];
    return { named, isClear, isQuoted: true };
  }

  const end = from.indexOf('\n');
  const rest = (end < 0 ? from : from.slice(0, end)).trimEnd();
  if (!rest) return { named: [], isClear: isDirect };
  // What closes something around it can stand right behind it too.
  const [piece = ''] = FIRST.exec(rest) ?? [];
  const first = piece.replace(/["'`()[\]{}]+$/, '');
  const next = rest.slice(first.length);
  const isNumber = NUMBER.test(first) && CLOSED.test(next);
  // Words behind it can also be a sentence, and a number can go on in the next line. YAML knows more about both.
  if (operator === ':') return { named: isNumber ? valueOf(name, first) : [], isClear: false };
  const isClear =
    isNumber || (isDirect && HAS_WORD.test(first) && !SPECIAL.test(piece) && !next.startsWith(','));
  // Up to the end of a word in any case. Few signs without one stand everywhere, such as the bracket that begins a list.
  const least = HAS_WORD.test(first) ? first.length : TO_WORD.exec(rest)?.[0].length;
  if (least === undefined && !(isDirect && rest.length >= 4)) return { named: [], isClear };
  return { named: [{ name, text: rest, least: least ?? rest.length }], isClear };
}

/** In double quotes, a break of a line can be written as "\n". */
function breaksIn(name: string, value: string): Named[] {
  if (!value.includes(String.raw`\n`)) return [];
  try {
    return valueOf(name, JSON.parse(`"${value}"`) as string);
  } catch {
    return [];
  }
}

/** A place of a name, by how many signs stand before it in the text as it is written. */
type Places = Map<number, { name: string; isClear: boolean; isQuoted: boolean; hasSign: boolean }>;

/** A note in YAML, and another value behind a comma. Both are a part of the value for YAML, and not for all others. */
const NOTE = /[;,]|\s\/\//;

/** Words behind the first one that are more than words, such as "= 123" or "OTHER=1". */
const MORE = /\s[^\p{L}\p{N}]|\s.*=/su;

/** One value in YAML, without quotes. */
function plain(name: string, value: string): Behind {
  const isWhole = ![NOTE, SPECIAL, MORE].some((one) => one.test(value));
  if (isWhole) return { named: valueOf(name, value), isClear: true };
  const named = readingsOf(value).flatMap(({ text }) => {
    const first = text.split(NOTE, 1)[0]?.trimEnd() ?? '';
    return HAS_WORD.test(text)
      ? { name, text, least: HAS_WORD.test(first) ? first.length : text.length }
      : [];
  });
  return { named, isClear: false };
}

function inScalar(name: string, { value, source, type, tag }: Scalar): Behind {
  // Where nothing is written, something can be meant that YAML does not know.
  if (value === null || value === '')
    return { named: [], isClear: source !== '' || type !== 'PLAIN' };
  if (typeof value !== 'string')
    // A number can be printed in another form than it is written.
    return {
      named: [JSON.stringify(value), source ?? ''].flatMap((one) => valueOf(name, one)),
      isClear: tag === undefined,
    };
  const found =
    type === 'PLAIN'
      ? plain(name, value)
      : { named: valueOf(name, value), isClear: !REFERS.test(value) };
  return { ...found, isClear: found.isClear && tag === undefined };
}

/** Makes places clear that JSON or YAML knows, and gives back what stands there, also inside of something else. */
function inYaml(text: string, places: Places): Named[] {
  const found: Named[] = [];
  // JSON is YAML too, apart from notes in it.
  const yaml = text.replace(/^[ \t]*\/\/.*$/gm, (note) => ' '.repeat(note.length));
  try {
    for (const document of parseAllDocuments(yaml))
      visit(document, {
        Pair: (_, { key, value }) => {
          if (!isScalar(key) || !key.range) return;
          const [start] = key.range;
          // It can have quotes.
          const place = places.get(start) ?? places.get(start + 1);
          if (place?.name.toLowerCase() !== String(key.value).toLowerCase() || place.isClear)
            return;
          let isClear = document.errors.length === 0;
          const unclear = () => {
            isClear = false;
          };
          if (value !== null)
            visit(value as Scalar, {
              Scalar: (_, scalar) => {
                const one = inScalar(place.name, scalar);
                found.push(...one.named);
                isClear &&= one.isClear;
              },
              // Nobody knows if its names are the secret, or what stands behind them.
              Map: unclear,
              Alias: unclear,
            });
          place.isClear = isClear;
        },
      });
  } catch {
    // It is something else.
  }
  return found;
}

/** A note before it, such as "# The PIN of the till". When no sign follows it there, it is only a word. */
const IN_NOTE = /^\s*[#;]+\s|(?:^|\s)(?:#+|\/\/+)\s/;
/** Nobody writes a note behind more. */
const LONGEST = 1000;

function find(text: string, names: readonly string[]): Names {
  const any = names.join('|');
  // Most files have none of them.
  if (!any || !new RegExp(any, 'i').test(text)) return { named: [], unclear: [] };
  const words = new RegExp(String.raw`(?<!\w)(?:${any})(?!\w)`, 'gi');
  const nameOf = (word: string) =>
    names.find((name) => name.toLowerCase() === word.toLowerCase()) ?? word;
  const named: Named[] = [];
  const places: Places = new Map();
  for (const { text: one, written } of readingsOf(text))
    for (const { 0: word, index } of one.matchAll(words)) {
      const at = written?.begins[index] ?? index;
      const place = places.get(at) ?? {
        ...{ name: nameOf(word), isClear: false, isQuoted: false, hasSign: false },
      };
      places.set(at, place);
      if (place.isQuoted) continue;
      const isIndented = /(?:^|\n)[ \t]+$/.test(one.slice(Math.max(0, index - 99), index));
      const found = behind(place.name, one.slice(index + word.length), isIndented);
      if (!found) continue;
      named.push(...found.named);
      // The text as it is written comes first. In plain, a backslash is gone that could mean something.
      if (!place.hasSign) place.isClear = found.isClear;
      place.hasSign = true;
      place.isQuoted = found.isQuoted ?? false;
    }
  if ([...places.values()].some(({ isClear }) => !isClear)) named.push(...inYaml(text, places));

  const unclear: { name: string; line: number }[] = [];
  let [line, start] = [1, 0];
  for (const [at, { name, isClear, hasSign }] of [...places].sort(([a], [b]) => a - b)) {
    for (let end = text.indexOf('\n', start); end >= 0 && end < at;) {
      line++;
      start = end + 1;
      end = text.indexOf('\n', start);
    }
    const isWord = !hasSign && at - start < LONGEST && IN_NOTE.test(text.slice(start, at));
    if (!isClear && !isWord) unclear.push({ name, line });
  }
  return { named, unclear };
}

/** A plan asks for the same several times, and reading a large file takes seconds. */
const known = new Map<string, Names>();

/** All that a text says about these names. */
export function readNames(text: string, names: readonly string[]): Names {
  const key = `${names.join()}=${text}`;
  const found = known.get(key) ?? find(text, names);
  known.set(key, found);
  return found;
}
