/** An answer that does not look as expected. The message names the place. */
export class WrongShape extends Error {}

/** One part of an answer in JSON. It is checked when it is read, and it knows where it stands. */
export class Part {
  readonly #value: unknown;
  readonly #place: string;

  constructor(value: unknown, place = '') {
    this.#value = value;
    this.#place = place;
  }

  #wrong(expected: string): WrongShape {
    return new WrongShape(`${this.#place || 'the whole answer'} is not ${expected}`);
  }

  part(key: string): Part {
    if (typeof this.#value !== 'object' || this.#value === null || Array.isArray(this.#value))
      throw this.#wrong('an object');
    const value = (this.#value as Record<string, unknown>)[key];
    return new Part(value, this.#place ? `${this.#place}.${key}` : key);
  }

  get given(): boolean {
    return this.#value !== undefined && this.#value !== null;
  }

  list(): Part[] {
    if (!Array.isArray(this.#value)) throw this.#wrong('a list');
    return this.#value.map((value, i) => new Part(value, `${this.#place}[${i}]`));
  }

  text(): string {
    if (typeof this.#value !== 'string') throw this.#wrong('a text');
    return this.#value;
  }

  number(): number {
    if (!Number.isSafeInteger(this.#value) || (this.#value as number) < 0)
      throw this.#wrong('a whole number');
    return this.#value as number;
  }

  yes(): boolean {
    if (typeof this.#value !== 'boolean') throw this.#wrong('true or false');
    return this.#value;
  }
}
