// Reads single values out of the plan. Whatever is wrong is said with its line, because a person wrote it.
import { isMap, isScalar, isSeq, LineCounter, parseDocument, type Document } from 'yaml';
import { Problem } from '../messages/index.js';
import { closest } from './closest.js';

/** Where the plan is in a project. */
export const PLAN = 'openspec/autobuild.yaml';
export const AGAIN = 'start "openspec-autobuild plan" again';

const wrongAt = (line: number, message: string, next: string) =>
  new Problem(`Line ${line} of ${PLAN}: ${message}`, next);

export class Field {
  /** How the file calls it. */
  readonly name: string;
  readonly line: number;
  readonly #node: unknown;
  readonly #lines: LineCounter;

  constructor(name: string, node: unknown, line: number, lines: LineCounter) {
    this.name = name;
    this.#node = node;
    this.#lines = lines;
    this.line = this.#lineOf(node) ?? line;
  }

  #lineOf(node: unknown): number | undefined {
    const { range } = (node ?? {}) as { range?: [number, number, number] | null };
    // Behind the last sign of the file, there is no line any more.
    return range ? this.#lines.linePos(range[0]).line || undefined : undefined;
  }

  #of(name: string, node: unknown, line = this.line): Field {
    return new Field(name, node, line, this.#lines);
  }

  wrong(message: string, next: string): Problem {
    return wrongAt(this.line, message, `${next} Then ${AGAIN}.`);
  }

  /** The names in the file are checked, so that a slip of the pen does not stay unseen. */
  unknown(what: string, name: string, names: readonly string[], more = ''): Problem {
    const near = closest(name, names);
    const meant = near === undefined ? 'Take it out.' : `Did you mean "${near}"? Correct it.`;
    return this.wrong(`There is no ${what} "${name}".`, `${meant}${more}`);
  }

  /** Nothing behind the name is the same as no field at all. */
  get given(): boolean {
    return this.#node !== undefined && !(isScalar(this.#node) && this.#node.value === null);
  }

  text(): string {
    if (isScalar(this.#node) && this.#node.value !== null) {
      // A change can be called 2027, and that is a name here and not a number.
      const { value, source } = this.#node;
      const text = typeof value === 'string' ? value : (source ?? '');
      if (text.trim()) return text;
    }
    throw this.wrong(`"${this.name}" has no text.`, 'Write it behind the name, on the same line.');
  }

  /** A text that has to be one line, also when it is written over several that YAML joins. */
  oneLine(next: string): string {
    const text = this.text().trim();
    if (/[\r\n]/.test(text)) throw this.wrong(`"${this.name}" has more than one line.`, next);
    return text;
  }

  amount(): number {
    const value = isScalar(this.#node) ? this.#node.value : undefined;
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
    throw this.wrong(`"${this.name}" is not a number above zero.`, 'Write one, such as 20.');
  }

  count(): number {
    const value = isScalar(this.#node) ? this.#node.value : undefined;
    if (Number.isSafeInteger(value) && (value as number) > 0) return value as number;
    throw this.wrong(`"${this.name}" is not a whole number above zero.`, 'Write one, such as 5.');
  }

  get isYesOrNo(): boolean {
    return isScalar(this.#node) && typeof this.#node.value === 'boolean';
  }

  yes(): boolean {
    const value = isScalar(this.#node) ? this.#node.value : undefined;
    if (typeof value === 'boolean') return value;
    throw this.wrong(`"${this.name}" is neither true nor false.`, 'Write one of these two words.');
  }

  list(): Field[] {
    if (!this.given) return [];
    if (!isSeq(this.#node))
      throw this.wrong(
        `"${this.name}" is not a list.`,
        'Begin each entry on a line of its own with "- ".',
      );
    return this.#node.items.map((node) => this.#of(this.name, node));
  }

  /** The names in it that a person has chosen, each with what is behind it. */
  entries(): { key: Field; value: Field }[] {
    if (!this.given) return [];
    if (!isMap(this.#node))
      throw this.wrong(
        `"${this.name}" is not made of names with something behind them.`,
        'Write each one on a line of its own, such as "name: text".',
      );
    return this.#node.items.map(({ key, value }) => {
      const field = this.#of('name', key);
      return { key: field, value: this.#of(field.text(), value ?? undefined, field.line) };
    });
  }

  /** The fields that it may have. Any other name is a mistake. */
  fields<Name extends string>(names: readonly Name[]): (name: Name) => Field {
    const found = new Map<string, Field>();
    for (const { key, value } of this.entries()) {
      if (!(names as readonly string[]).includes(value.name))
        throw key.unknown(
          'field',
          value.name,
          names,
          ' A note for yourself can be a comment, which begins with "#".',
        );
      found.set(value.name, value);
    }
    return (name) => found.get(name) ?? this.#of(name, undefined);
  }

  needed(example: string): this {
    if (this.given) return this;
    throw this.wrong(`"${this.name}" is missing.`, `Write it there, such as "${example}".`);
  }
}

export const notUtf8 = () =>
  new Problem(
    `The file ${PLAN} is not saved as UTF-8, so it cannot be read.`,
    `Save it with this encoding in your editor, and ${AGAIN}.`,
  );

/** Opens the text. Its comments and its order are part of the document. */
export function openPlan(text: string): { document: Document; root: Field } {
  // UTF-16 without a mark at its beginning looks like UTF-8 with an empty sign behind each letter.
  if (text.includes('\0')) throw notUtf8();
  const lines = new LineCounter();
  const document = parseDocument(text, { lineCounter: lines, prettyErrors: false });
  const [error] = document.errors;
  if (error)
    throw wrongAt(
      lines.linePos(error.pos[0]).line || 1,
      `This cannot be read: ${error.message.replace(/\.$/, '')}.`,
      `Correct it, and ${AGAIN}. If something is missing at a line, the mistake can also be in the line before.`,
    );
  if (!isMap(document.contents))
    throw new Problem(
      `The file ${PLAN} has no fields, such as "version: 1".`,
      `Put its text back, or delete the file and ${AGAIN}. That makes a new plan.`,
    );
  return { document, root: new Field('the plan', document.contents, 1, lines) };
}
