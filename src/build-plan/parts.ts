// Finds in a line what some other lines have too, and what the last commit does not have.
//
// A part is whatever stands next to each other in a line. It begins and ends where a word does, in the lines or in the
// text that is searched. So a word is found inside of a longer one, and also when a program has cut it. But two words
// that only share some letters have no part in common. Nothing here knows what a part means, what it looks like, or
// where it has to stand.

/**
 * Where each sign of a text begins and ends in the line as it is written, with the end of that line as the last
 * beginning. Something can stand between two signs that means nothing by itself, such as a backslash in JSON.
 */
export interface Written {
  begins: readonly number[];
  ends: readonly number[];
}

/** One way to read a line. */
export interface Reading {
  text: string;
  /** Missing when it is the line as it is written. */
  written?: Written;
}

/** What is written for the signs from this one up to another one. */
export const asWritten = (written: Written | undefined, start: number, end: number) => ({
  start: written?.begins[start] ?? start,
  end: written?.ends[end - 1] ?? end,
});

/** A part with fewer signs, as it is written, says nothing and would be found everywhere. */
const SHORTEST = 4;
/** So many parts are looked at that end at the same place. More only are there in a text that repeats itself. */
const MOST = 50;

const [WORD, SPACE, OTHER] = [1, 2, 3];
/** What each sign is, found out when it comes for the first time. A word has letters and numbers. */
const KINDS = new Uint8Array(0x10000);
function kindAt(text: string, index: number): number {
  // Around a line, there is nothing.
  if (index < 0 || index >= text.length) return SPACE;
  const code = text.charCodeAt(index);
  const known = KINDS[code];
  if (known) return known;
  const sign = String.fromCharCode(code);
  return (KINDS[code] = /[\p{L}\p{N}]/u.test(sign) ? WORD : /\s/.test(sign) ? SPACE : OTHER);
}
const isInWord = (text: string, index: number) =>
  kindAt(text, index - 1) === WORD && kindAt(text, index) === WORD;

/**
 * The edge of a word counts as a sign too. So "pass" alone is something else than the beginning of "password". Real
 * signs have smaller numbers, and larger ones stand between two lines.
 */
const EDGE = 0x10000;

/** Gives every sign of a text with its place, and the edges of its words between them. */
function eachSign(text: string, take: (sign: number, index: number) => void): void {
  let isWord = false;
  for (let index = 0; index < text.length; index++) {
    const isNext = kindAt(text, index) === WORD;
    if (isNext !== isWord) take(EDGE, index);
    isWord = isNext;
    take(text.charCodeAt(index), index);
  }
  if (isWord) take(EDGE, text.length);
}

/** A list of numbers with a fixed length. A file has hundreds of thousands of signs, and objects would fill the memory. */
class Numbers {
  readonly #all: Int32Array;
  constructor(length: number) {
    this.#all = new Int32Array(length);
  }
  get(index: number): number {
    return this.#all[index] ?? 0;
  }
  set(index: number, value: number): void {
    this.#all[index] = value;
  }
}

/** A part of a line, from one sign up to another one, as it is written. */
export interface Found {
  start: number;
  end: number;
  place: string;
}

/** A part that a text has in common with the lines. */
interface Common {
  start: number;
  end: number;
  /** Where it leads in the form that it has in the lines, and how many signs that one has. */
  state: number;
  length: number;
  /** It begins or ends inside of a longer word of the text, and these are their places. */
  inside: readonly number[];
}

/** The signs of a text that were looked at so far. The same one is used for every text, because there are many. */
class Signs {
  text = '';
  written: Written | undefined;
  #count = 0;
  #room = 0;
  #places = new Numbers(0);
  #isEdge = new Numbers(0);
  /** From each sign on, the first one with which a part can begin, for so many signs. */
  #firsts = new Numbers(0);
  #known = 0;
  /** Where the word begins that each place is in, and the words that somebody has asked for. */
  #begins = new Numbers(0);
  #begin = 0;
  #last = 0;
  readonly #words = new Map<number, string>();

  startWith({ text, written }: Reading): void {
    this.text = text;
    this.written = written;
    this.#count = this.#known = this.#begin = 0;
    if (this.#words.size) this.#words.clear();
    // There can be an edge before each sign, and one behind the last one.
    const most = 2 * text.length + 1;
    if (this.#room >= most) return;
    this.#room = 2 * most;
    this.#places = new Numbers(this.#room);
    this.#isEdge = new Numbers(this.#room);
    this.#firsts = new Numbers(this.#room);
    this.#begins = new Numbers(this.#room);
  }

  /** Gives back the number of the sign. */
  add(sign: number, index: number): number {
    const number = this.#count++;
    this.#last = index;
    const isEdge = sign === EDGE;
    this.#places.set(number, index);
    this.#isEdge.set(number, Number(isEdge));
    if (isEdge) this.#begin = index;
    else this.#begins.set(index, this.#begin);
    const kind = kindAt(this.text, index);
    // Nothing begins with a space, inside of a word, or with the end of the word before it.
    const canBegin = isEdge ? kind === WORD : kind !== SPACE && !isInWord(this.text, index);
    while (canBegin && this.#known <= number) this.#firsts.set(this.#known++, number);
    return number;
  }

  isEdge = (number: number) => this.#isEdge.get(number) === 1;
  placeOf = (number: number) =>
    number < this.#count ? this.#places.get(number) : this.text.length;
  firstFrom = (number: number) => (number < this.#known ? this.#firsts.get(number) : this.#count);
  /** With all that stands between them and the signs around them. */
  lengthOf = (start: number, end: number) =>
    (this.written?.begins[end] ?? end) -
    (this.written?.ends[start - 1] ?? (this.written ? 0 : start));

  /** The whole word that this place is in. */
  wordAt(index: number): string {
    // The next place is in the word that was looked at last.
    const begin = index > this.#last ? this.#begin : this.#begins.get(index);
    const known = this.#words.get(begin);
    if (known !== undefined) return known;
    let end = index;
    while (kindAt(this.text, end) === WORD) end++;
    const word = this.text.slice(begin, end);
    this.#words.set(begin, word);
    return word;
  }
}

/** A line that is learned, and what is said in the place of its parts. */
export interface Line extends Reading {
  place: string;
}

/**
 * Every part of some lines. This is a suffix automaton: it grows with the length of the lines and not with the number of
 * their parts, and each sign of a text is looked at once. Each of its states has a number and stands for all parts that
 * end at the same places of the lines.
 */
export class Parts {
  readonly #lines: readonly Line[];
  /** All signs of all lines, where each begins as it is written in its line, and where the one before it ends. */
  readonly #signs: Numbers;
  readonly #writtenFrom: Numbers;
  readonly #writtenBefore: Numbers;

  /** The first state is where every part begins. */
  #states = 1;
  #last = 0;
  /** How many signs the longest part of a state has. */
  readonly #length: Numbers;
  /** Where the longest part leads that is an end of these and also stands elsewhere. Less than zero for none. */
  readonly #shorter: Numbers;
  /** The last sign of the first of them, among all signs, and the first line in which one of them stands. */
  readonly #end: Numbers;
  readonly #line: Numbers;
  /** How many signs the longest of them has that is in the commit too. All shorter ones are ends of it. */
  readonly #open: Numbers;
  /** Where the longest part leads when a word of the lines begins with it, or zero. */
  readonly #begun: Numbers;
  /** The next state from here on, over the shorter parts, whose longest one begins a word, or ends one. Or zero. */
  readonly #beginning: Numbers;
  readonly #ending: Numbers;

  /** The ways from one state to another one with a sign. Those of one state are a chain, and the first way has number 1. */
  #ways = 0;
  readonly #firstWay: Numbers;
  readonly #nextWay: Numbers;
  readonly #from: Numbers;
  readonly #sign: Numbers;
  readonly #to: Numbers;
  /** Finds a way by its beginning and its sign. */
  readonly #table: Numbers;
  readonly #mask: number;

  /** Longer words of the commit in which something of the lines begins or ends, such as "password" with "pass". */
  readonly #openWords = new Set<string>();
  readonly #text = new Signs();

  constructor(lines: readonly Line[]) {
    this.#lines = lines;
    let count = 0;
    for (const { text } of lines) {
      eachSign(text, () => count++);
      count++;
    }
    // An automaton never has more states and ways than this.
    const [states, ways] = [2 * count + 2, 3 * count + 2];
    this.#signs = new Numbers(count + 1);
    this.#writtenFrom = new Numbers(count + 1);
    this.#writtenBefore = new Numbers(count + 1);
    this.#length = new Numbers(states);
    this.#shorter = new Numbers(states);
    this.#end = new Numbers(states);
    this.#line = new Numbers(states);
    this.#open = new Numbers(states);
    this.#begun = new Numbers(states);
    this.#beginning = new Numbers(states);
    this.#ending = new Numbers(states);
    this.#firstWay = new Numbers(states);
    this.#nextWay = new Numbers(ways);
    this.#from = new Numbers(ways);
    this.#sign = new Numbers(ways);
    this.#to = new Numbers(ways);
    let size = 16;
    while (size < 2 * ways) size *= 2;
    this.#table = new Numbers(size);
    this.#mask = size - 1;
    this.#shorter.set(0, -1);

    let number = 0;
    const learn = ({ text, written }: Line, line: number) => {
      const add = (sign: number, index: number) => {
        this.#writtenFrom.set(number, written?.begins[index] ?? index);
        this.#writtenBefore.set(number, written?.ends[index - 1] ?? (written ? 0 : index));
        this.#add(number++, sign, line);
      };
      eachSign(text, add);
      // No text has this one, so no part goes on in the next line.
      add(EDGE + 1 + line, text.length);
    };
    // Something short can be longer as it is written, and the first place says that. So these come first.
    for (const isFirst of [true, false])
      for (const [i, line] of lines.entries())
        if ((line.written !== undefined) === isFirst) learn(line, i);
    this.#findEdges();
  }

  /** The number of the place in the table for this way. It is there, or the place is free. */
  #find(from: number, sign: number): number {
    let at = (Math.imul(from, 0x9e3779b1) ^ Math.imul(sign, 0x85ebca6b)) >>> 7;
    for (; ; at++) {
      const way = this.#table.get(at & this.#mask);
      if (way === 0 || (this.#from.get(way) === from && this.#sign.get(way) === sign))
        return at & this.#mask;
    }
  }

  /** Where this sign leads. Zero when it leads nowhere, because nothing leads back to the first state. */
  #next = (from: number, sign: number): number =>
    this.#to.get(this.#table.get(this.#find(from, sign)));

  #lead(from: number, sign: number, to: number): void {
    const at = this.#find(from, sign);
    let way = this.#table.get(at);
    if (way === 0) {
      way = ++this.#ways;
      this.#table.set(at, way);
      this.#from.set(way, from);
      this.#sign.set(way, sign);
      this.#nextWay.set(way, this.#firstWay.get(from));
      this.#firstWay.set(from, way);
    }
    this.#to.set(way, to);
  }

  /** The way in which every suffix automaton grows by one sign. */
  #add(number: number, sign: number, line: number): void {
    this.#signs.set(number, sign);
    const now = this.#states++;
    this.#length.set(now, number + 1);
    this.#end.set(now, number);
    this.#line.set(now, line);
    let state = this.#last;
    for (; state >= 0 && this.#next(state, sign) === 0; state = this.#shorter.get(state))
      this.#lead(state, sign, now);
    this.#last = now;
    if (state < 0) return;
    const old = this.#next(state, sign);
    if (this.#length.get(old) === this.#length.get(state) + 1) {
      this.#shorter.set(now, old);
      return;
    }
    const part = this.#states++;
    this.#length.set(part, this.#length.get(state) + 1);
    this.#end.set(part, this.#end.get(old));
    this.#line.set(part, line);
    for (let way = this.#firstWay.get(old); way; way = this.#nextWay.get(way))
      this.#lead(part, this.#sign.get(way), this.#to.get(way));
    for (; state >= 0 && this.#next(state, sign) === old; state = this.#shorter.get(state))
      this.#lead(state, sign, part);
    this.#shorter.set(part, this.#shorter.get(old));
    this.#shorter.set(old, part);
    this.#shorter.set(now, part);
  }

  /** Notes from where on the edges of words are found. */
  #findEdges(): void {
    for (let state = 1; state < this.#states; state++) {
      const shorter = this.#shorter.get(state);
      const length = this.#length.get(shorter);
      if (length && this.#signs.get(this.#end.get(state) - length) === EDGE)
        this.#begun.set(shorter, state);
    }
    // From the shortest to the longest, so that what comes next from a state is known already.
    const counts = new Numbers(this.#last + 2);
    for (let state = 1; state < this.#states; state++)
      counts.set(this.#length.get(state), counts.get(this.#length.get(state)) + 1);
    for (let length = 1, before = 0; length <= this.#length.get(this.#last); length++) {
      const count = counts.get(length);
      counts.set(length, before);
      before += count;
    }
    const sorted = new Numbers(this.#states);
    for (let state = 1; state < this.#states; state++) {
      const at = counts.get(this.#length.get(state));
      sorted.set(at, state);
      counts.set(this.#length.get(state), at + 1);
    }
    for (let i = 0; i < this.#states - 1; i++) {
      const state = sorted.get(i);
      const shorter = this.#shorter.get(state);
      this.#beginning.set(state, this.#begun.get(state) ? state : this.#beginning.get(shorter));
      this.#ending.set(state, this.#next(state, EDGE) ? state : this.#ending.get(shorter));
    }
    // And back: whatever is in a line, its end is there too.
    for (let i = this.#states - 2; i >= 0; i--) {
      const state = sorted.get(i);
      const shorter = this.#shorter.get(state);
      this.#line.set(shorter, Math.min(this.#line.get(shorter), this.#line.get(state)));
    }
  }

  /** Everybody can read this text, so its parts are not hidden. */
  open(reading: Reading): void {
    const signs = this.#text;
    signs.startWith(reading);
    this.#follow(signs, (state, length, last, index) => {
      if (length > this.#open.get(state)) {
        this.#open.set(state, length);
        for (let one = this.#shorter.get(state); one > 0; one = this.#shorter.get(one)) {
          if (this.#open.get(one) === this.#length.get(one)) break;
          this.#open.set(one, this.#length.get(one));
        }
      }
      this.#eachPart(signs, state, length, last, index, ({ inside }) => {
        for (const place of inside) this.#openWords.add(signs.wordAt(place));
      });
    });
  }

  /** What this text has in common with the lines and not with the commit. */
  in(reading: Reading): Found[] {
    const found: Found[] = [];
    const signs = this.#text;
    signs.startWith(reading);
    this.#follow(signs, (state, length, last, index) => {
      this.#eachPart(signs, state, length, last, index, (part) => {
        if (part.length <= this.#open.get(part.state)) return;
        if (part.inside.some((place) => this.#openWords.has(signs.wordAt(place)))) return;
        const place = this.#lines[this.#line.get(part.state)]?.place ?? '';
        found.push({ ...asWritten(signs.written, part.start, part.end), place });
      });
    });
    return found;
  }

  /** Says after each sign of a text how many up to there stand in the lines too, and where these lead. */
  #follow(
    signs: Signs,
    visit: (state: number, length: number, last: number, index: number) => void,
  ): void {
    let state = 0;
    let length = 0;
    eachSign(signs.text, (sign, index) => {
      const last = signs.add(sign, index);
      let next = this.#next(state, sign);
      while (next === 0 && state > 0) {
        state = this.#shorter.get(state);
        length = this.#length.get(state);
        next = this.#next(state, sign);
      }
      state = next;
      length = next ? length + 1 : 0;
      if (length) visit(state, length, last, index);
    });
  }

  /** Gives every part with its own beginning that ends with this sign. Of those with the same one, the longest counts. */
  #eachPart(
    signs: Signs,
    found: number,
    count: number,
    last: number,
    index: number,
    onPart: (part: Common) => void,
  ): void {
    // In another reading, one sign can stand for many.
    if (!signs.written && count < SHORTEST) return;
    const { text } = signs;
    let [state, length, end] = [found, count, index + 1];
    /** One when only the lines have the edge of a word at the end. */
    let more = 0;
    if (signs.isEdge(last)) {
      // That is the beginning of the next word.
      if (kindAt(text, index) === WORD) return;
      end = index;
    } else if (kindAt(text, index) === SPACE) return;
    else if (isInWord(text, end)) {
      const ending = this.#ending.get(state);
      if (ending === 0) return;
      more = 1;
      length = (ending === state ? length : this.#length.get(ending)) + 1;
      state = this.#next(ending, EDGE);
    }
    const inside = more ? [end] : [];
    /** A part of so many signs, which leads to this state or to a shorter one. False when it says nothing. */
    const give = (to: number, length: number, number: number, inside: readonly number[]) => {
      const start = signs.placeOf(number);
      if (signs.lengthOf(start, end) < SHORTEST) return false;
      let own = to;
      for (let one = own; this.#length.get(one) >= length; one = this.#shorter.get(one)) own = one;
      const stop = this.#end.get(own) + 1;
      if (this.#writtenFrom.get(stop) - this.#writtenBefore.get(stop - length) >= SHORTEST)
        onPart({ start, end, state: own, length, inside });
      return true;
    };
    const numberOf = (length: number) => last + 1 - (length - more);
    const first = signs.firstFrom(numberOf(length));
    if (first <= last) give(state, last + 1 - first + more, first, inside);

    /** The same with the edge of a word of the lines before it, where this text has none. */
    const giveBegun = (to: number, length: number) => {
      const number = numberOf(length);
      const start = signs.placeOf(number);
      return !isInWord(text, start) || give(to, length + 1, number, [...inside, start]);
    };
    if (length < this.#length.get(state)) {
      if (this.#signs.get(this.#end.get(state) - length) === EDGE) giveBegun(state, length);
    } else if (this.#begun.get(state)) giveBegun(this.#begun.get(state), length);
    let one = this.#beginning.get(this.#shorter.get(state));
    for (let i = 0; one && i < MOST; i++, one = this.#beginning.get(this.#shorter.get(one)))
      if (!giveBegun(this.#begun.get(one), this.#length.get(one))) break;
  }
}
