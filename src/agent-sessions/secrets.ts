/** A part of a secret with several lines is only looked for when it is not an ordinary word. */
const SHORTEST_LINE = 8;

const inJson = (text: string) => JSON.stringify(text).slice(1, -1);
const forPattern = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');

/** Every way in which programs commonly write a value: as it is, in JSON, in JSON inside of JSON, in a link. */
function* spellings(value: string): Generator<string> {
  const lines = value.split(/\r?\n/).map((line) => line.trim());
  const long = lines.length > 1 ? lines.filter((line) => line.length >= SHORTEST_LINE) : [];
  for (const text of [value, value.trim(), ...long]) {
    yield text;
    yield inJson(text);
    yield inJson(inJson(text));
    // The way through a buffer replaces broken characters, which a link cannot hold.
    yield encodeURIComponent(Buffer.from(text).toString());
  }
}

/** Replaces the values that nobody may see by their names. */
export class Secrets {
  readonly #names = new Map<string, string>();
  readonly #pattern: RegExp | undefined;

  constructor(values: Readonly<Record<string, string>>) {
    for (const [name, value] of Object.entries(values))
      if (value.trim())
        for (const text of spellings(value))
          if (!this.#names.has(text)) this.#names.set(text, `[secret ${name}]`);
    // The longest first, because one secret can be the beginning of another.
    const all = [...this.#names.keys()].sort((a, b) => b.length - a.length);
    if (all.length) this.#pattern = new RegExp(all.map(forPattern).join('|'), 'g');
  }

  clean(text: string): string {
    return this.#pattern
      ? text.replace(this.#pattern, (found) => this.#names.get(found) ?? '')
      : text;
  }

  /** The same for every text inside of a value, also in the names of its parts. */
  cleanAll(value: unknown): unknown {
    if (typeof value === 'string') return this.clean(value);
    if (typeof value === 'number') {
      const cleaned = this.clean(String(value));
      return cleaned === String(value) ? value : cleaned;
    }
    if (Array.isArray(value)) return value.map((entry) => this.cleanAll(entry));
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [this.clean(key), this.cleanAll(inner)]),
    );
  }

  /** A line of a log. JSON stays JSON, and a line without a secret stays exactly as it was. */
  cleanLine(line: string): string {
    if (!this.#pattern) return line;
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      return this.clean(line);
    }
    const cleaned = JSON.stringify(this.cleanAll(value));
    return cleaned === JSON.stringify(value) ? line : cleaned;
  }
}
