// Changes single lines of the plan. Everything else in the file belongs to the person and stays as it is, to the
// letter. Nothing that they wrote is ever written anew by a library, because that gives numbers, notes and
// spaces another form. The library only says where something stands.
import {
  isMap,
  isScalar,
  isSeq,
  LineCounter,
  parseDocument,
  stringify,
  type Node,
  type Pair,
  type Scalar,
  type YAMLMap,
} from 'yaml';
import { Problem } from '../messages/index.js';
import { AGAIN, PLAN } from './field.js';
import type { Need } from './file.js';

const TITLE = '# Not built now, and why. The program writes this list anew each time.';

/** A text as YAML writes it on one line. */
const plain = (text: string) => stringify(text, { lineWidth: 0 }).trimEnd();
/** The same between "{" and "}", where more signs have a meaning. */
const quoted = (text: string) => JSON.stringify(text);

type Pairs = Pair<Scalar, Node | null>[];

const nameOf = (node: unknown) => {
  const { value, source } = node as Scalar;
  return typeof value === 'string' ? value : (source ?? String(value));
};

/** Where the last sign of it is. Notes behind it do not belong to it, whatever the library says. */
function lastSign(node: Node): number {
  if (isMap(node) && !node.flow) {
    const pair = (node.items as Pairs).at(-1);
    if (pair) return lastSign(pair.value ?? pair.key);
  }
  if (isSeq(node) && !node.flow) {
    const item = node.items.at(-1);
    if (item) return lastSign(item as Node);
  }
  const [start = 0, end = 0] = node.range ?? [];
  return Math.max(start, end - 1);
}

const isNote = (line = '') => /^\s*#/.test(line);
const indentOf = (line = '') => line.search(/\S/);

interface Entry {
  name: string;
  map: YAMLMap;
  /** So many spaces are in front of its "-". */
  indent: number;
  first: number;
  /** With the notes below it that stand further to the right. */
  last: number;
}

/** The text in lines, counted from 0, and where the parts of the plan stand in it. */
class Page {
  readonly lines: string[];
  readonly root: YAMLMap;
  readonly #counter = new LineCounter();
  readonly #end: string;

  constructor(text: string) {
    this.root = parseDocument(text, { lineCounter: this.#counter }).contents as YAMLMap;
    this.lines = text.split('\n');
    this.#end = text.includes('\r\n') ? '\r' : '';
  }

  get text(): string {
    return this.lines.join('\n');
  }

  /** That nothing can be added there. */
  wrongAt(node: Node, message: string, next: string): Problem {
    const line = this.lineOf(startOf(node)) + 1;
    return new Problem(`Line ${line} of ${PLAN}: ${message}`, `${next} Then ${AGAIN}.`);
  }

  lineOf(sign: number): number {
    return this.#counter.linePos(sign).line - 1;
  }

  columnOf(sign: number): number {
    return this.#counter.linePos(sign).col - 1;
  }

  insert(at: number, lines: readonly string[]): void {
    this.lines.splice(at, 0, ...lines.map((line) => line + this.#end));
  }

  pair(name: string, map = this.root): Pairs[number] | undefined {
    return (map.items as Pairs).find(({ key }) => nameOf(key) === name);
  }

  /** The line behind something, and behind the notes that stand further to the right than this. */
  behind(node: Node, indent: number): number {
    let line = this.lineOf(lastSign(node)) + 1;
    while (isNote(this.lines[line]) && indentOf(this.lines[line]) > indent) line++;
    return line;
  }

  /** The first line of the notes that stand right above a change. They are about it. */
  notesAbove({ first, indent }: Entry): number {
    let line = first;
    while (isNote(this.lines[line - 1]) && indentOf(this.lines[line - 1]) <= indent) line--;
    return line;
  }

  /** Those of the order, or the checks. */
  entries(of: 'order' | 'checks' = 'order'): Entry[] {
    const list = this.pair(of)?.value;
    if (!isSeq(list)) return [];
    return (list.items as YAMLMap[]).map((map) => {
      const first = this.lineOf(startOf(map));
      const indent = indentOf(this.lines[first]);
      const name = nameOf(map.get(of === 'order' ? 'change' : 'name', true));
      return { name, map, indent, first, last: this.behind(map, indent) - 1 };
    });
  }

  entry(name: string): Entry {
    const found = this.entries().find((entry) => entry.name === name);
    if (!found) throw new Error(`There is no "${name}" in the plan.`);
    return found;
  }
}

const startOf = (node: Node) => node.range?.[0] ?? 0;

/** YAML can be written in more ways than this file can add to. That is said before a session costs something. */
export function checkCanBeEdited(text: string): void {
  const page = new Page(text);
  if (page.root.flow)
    throw page.wrongAt(
      page.root,
      'All fields are between "{" and "}", and nothing can be added there.',
      'Write each one on a line of its own, such as "version: 1".',
    );
  const list = page.pair('order')?.value;
  if (!isSeq(list) || list.items.length === 0) return;
  const example = 'Write each change on a line of its own, such as "- change: add-login".';
  if (list.flow)
    throw page.wrongAt(
      list,
      'The order is between "[" and "]", and nothing can be added there.',
      example,
    );
  for (const { map, first } of page.entries())
    if (!/^\s*- +$/.test((page.lines[first] ?? '').slice(0, page.columnOf(startOf(map)))))
      throw page.wrongAt(map, 'This change does not begin right behind its "- ".', example);
}

/** Takes out what stands behind a name, such as "[]". The name and its notes stay. */
function emptied(text: string, name: string): string {
  const [start = 0, end = 0] = new Page(text).pair(name)?.value?.range ?? [];
  return end > start ? text.slice(0, start).trimEnd() + text.slice(end) : text;
}

const needLines = (needs: readonly Need[], indent: number) =>
  needs.map(({ change, why }) => `${' '.repeat(indent)}${plain(change)}: ${plain(why)}`);

function entryLines(name: string, needs: readonly Need[], indent: number): string[] {
  const start = ' '.repeat(indent);
  const lines = [`${start}- change: ${plain(name)}`];
  return needs.length ? [...lines, `${start}  needs:`, ...needLines(needs, indent + 4)] : lines;
}

/** Makes sure that there is a list to which something can be added. */
function withOrder(text: string): string {
  const page = new Page(text);
  const pair = page.pair('order');
  if (isSeq(pair?.value) && pair.value.items.length > 0) return text;
  if (pair) return emptied(text, 'order');
  const builder = page.pair('builder');
  page.insert(builder ? page.behind(builder.value ?? builder.key, 0) : 0, ['order:']);
  return page.text;
}

/** Writes a new change above another one and its notes, or behind all others. */
export function addEntry(
  text: string,
  name: string,
  needs: readonly Need[],
  above?: string,
): string {
  const page = new Page(withOrder(text));
  const entries = page.entries();
  const lines = entryLines(name, needs, entries[0]?.indent ?? 2);
  const last = entries.at(-1);
  const order = page.pair('order');
  if (above !== undefined) page.insert(page.notesAbove(page.entry(above)), lines);
  else if (last) page.insert(last.last + 1, lines);
  else if (order) page.insert(page.lineOf(startOf(order.key)) + 1, lines);
  return page.text;
}

/** Moves a change with the notes right above it behind another one, which stands further down. */
export function moveEntry(text: string, name: string, other: string): string {
  const page = new Page(text);
  const entry = page.entry(name);
  const from = page.notesAbove(entry);
  const to = page.entry(other).last + 1;
  const moved = page.lines.slice(from, entry.last + 1);
  page.lines.splice(to, 0, ...moved);
  page.lines.splice(from, moved.length);
  return page.text;
}

/** Adds something in front of the "}" of a map that is written in one line. */
function addInside(text: string, map: YAMLMap, more: string): string {
  const end = lastSign(map);
  const start = text.slice(0, end).trimEnd();
  const between = start.endsWith('{') ? '' : start.endsWith(',') ? ' ' : ', ';
  return `${start}${between}${more}${text.slice(end)}`;
}

export function addNeeds(text: string, name: string, needs: readonly Need[]): string {
  if (needs.length === 0) return text;
  const page = new Page(text);
  const { map, last } = page.entry(name);
  const inside = needs.map(({ change, why }) => `${quoted(change)}: ${quoted(why)}`).join(', ');
  const there = page.pair('needs', map);
  if (isMap(there?.value) && there.value.flow) return addInside(text, there.value, inside);
  if (map.flow) return addInside(text, map, `needs: {${inside}}`);
  const indent = page.columnOf(startOf(map));
  if (isMap(there?.value)) {
    const column = page.columnOf(startOf(there.value));
    page.insert(page.behind(there.value, column - 1), needLines(needs, column));
  } else if (there) page.insert(page.lineOf(startOf(there.key)) + 1, needLines(needs, indent + 2));
  else page.insert(last + 1, [`${' '.repeat(indent)}needs:`, ...needLines(needs, indent + 2)]);
  return page.text;
}

/** Takes out lines that the program has written. A note that somebody put behind them stays. */
function takeOut(page: Page, first: number, node: Node): void {
  const last = page.lineOf(lastSign(node));
  const rest = (page.lines[last] ?? '').slice(page.columnOf(lastSign(node)) + 1);
  const note = isScalar(node) ? /\s(#.*)$/.exec(rest.replace(/\r$/, ''))?.[1] : undefined;
  page.lines.splice(first, last - first + 1);
  if (note !== undefined) page.insert(first, [`  ${note}`]);
}

const reasonLines = (reasons: ReadonlyMap<string, string>) =>
  [...reasons].map(([name, why]) => `  ${plain(name)}: ${plain(why)}`);

/** Brings the list of what is not built up to date. Lines that are still right stay as they are. */
export function setNotReady(text: string, reasons: ReadonlyMap<string, string>): string {
  const value = new Page(text).pair('not_ready')?.value;
  // Only a list with a line for each change can stay in parts.
  const page = new Page(isMap(value) && !value.flow ? text : emptied(text, 'not_ready'));
  const pair = page.pair('not_ready');
  const left = new Map(reasons);
  if (!pair) {
    if (left.size === 0) return text;
    const at = (page.entries().at(-1)?.last ?? page.lines.length - 2) + 1;
    page.insert(at, ['', TITLE, 'not_ready:', ...reasonLines(left)]);
    return page.text;
  }
  const there = isMap(pair.value) ? (pair.value.items as Pairs) : [];
  let kept = 0;
  // From the last one to the first, so that the numbers of the lines stay right.
  for (const { key, value: why } of there.toReversed())
    if (why && left.get(nameOf(key)) === nameOf(why)) {
      left.delete(nameOf(key));
      kept++;
    } else takeOut(page, page.lineOf(startOf(key)), why ?? key);

  const line = page.lineOf(startOf(pair.key));
  if (kept || left.size) {
    page.insert(line + 1, reasonLines(left));
    return page.text;
  }
  takeOut(page, line, pair.key);
  const hasTitle = page.lines[line - 1]?.trim() === TITLE;
  const first = hasTitle ? line - 1 : line;
  const isApart = page.lines[first - 1]?.trim() === '';
  page.lines.splice(isApart ? first - 1 : first, line - first + (isApart ? 1 : 0));
  return page.text;
}

/** The fields of a check, each with what stands behind it in the file. */
export type Lines = readonly (readonly [field: string, value: string])[];

/** How a value reads in the file, on one line. */
export const asValue = (value: string | number | true | readonly string[]): string => {
  if (typeof value === 'string') return plain(value);
  if (typeof value !== 'object') return String(value);
  return `[${value.map((one) => (/^[a-z][\w-]*$/i.test(one) ? one : quoted(one))).join(', ')}]`;
};

/** Fills a list of checks that has nothing in it, or makes one at the end. With none, it says that there are none. */
export function addChecks(text: string, checks: readonly Lines[]): string {
  const page = new Page(text.endsWith('\n') ? text : `${text}\n`);
  const lines = checks.flatMap((fields) =>
    fields.map(([field, value], i) => `  ${i ? ' ' : '-'} ${field}: ${value}`),
  );
  const list = lines.length ? 'checks:' : 'checks: []';
  const pair = page.pair('checks');
  if (!pair) page.insert(page.lines.length - 1, ['', list, ...lines]);
  else {
    const at = page.lineOf(startOf(pair.key));
    page.lines[at] = (page.lines[at] ?? '').replace('checks:', list);
    page.insert(at + 1, lines);
  }
  return page.text;
}

/** If the file has this field for the check with this place in the list, whatever stands behind it. */
export function hasField(text: string, place: number, field: string): boolean {
  const page = new Page(text);
  const entry = page.entries('checks')[place];
  return entry !== undefined && page.pair(field, entry.map) !== undefined;
}

/** Writes one field of the check with this place in the list, or takes it out. A note behind it stays. */
export function setField(
  text: string,
  place: number,
  field: string,
  value: string | undefined,
): string {
  const page = new Page(text.endsWith('\n') ? text : `${text}\n`);
  const entry = page.entries('checks')[place];
  if (!entry) return text;
  // A line below it would break the file, and then nobody could read the next check in there.
  if (entry.map.flow)
    throw page.wrongAt(
      entry.map,
      'This check is between "{" and "}", and nothing can be added there.',
      'Write each of its fields on a line of its own, as docs/plan-file.md shows it.',
    );
  const there = page.pair(field, entry.map);
  if (!there) {
    const indent = ' '.repeat(page.columnOf(startOf(entry.map)));
    if (value !== undefined) page.insert(entry.last + 1, [`${indent}${field}: ${value}`]);
  } else if (value === undefined)
    takeOut(page, page.lineOf(startOf(there.key)), there.value ?? there.key);
  else {
    const [start = 0, end = start] = there.value?.range ?? [];
    return `${page.text.slice(0, start).trimEnd()} ${value}${page.text.slice(end)}`;
  }
  return page.text;
}
