// Uses the page of the trial project the way a person does: write, tick, press a button, and look.
// It reads HTML as a browser does, also HTML with mistakes, as far as this page needs it.
import { spawn } from 'node:child_process';
import { join } from 'node:path';

interface Element {
  tag: string;
  about: Record<string, string>;
  parent: Element | undefined;
  /** The form that this element belongs to. */
  form: Element | undefined;
  text: string;
}

const NEVER_CLOSED = new Set(['input', 'link', 'meta']);
const SIGNS: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};
const plain = (text: string) =>
  text.replace(/&(?:amp|lt|gt|quot|#39);/g, (sign) => SIGNS[sign] ?? '');

function* around(element: Element | undefined) {
  for (let one = element; one; one = one.parent) yield one;
}
const closest = (tag: string, element: Element | undefined) =>
  [...around(element)].find((one) => one.tag === tag);

/**
 * The elements of a page, by the rules for browsers: https://html.spec.whatwg.org/multipage/parsing.html
 * While a form is open, they leave out the beginning of another one, and the first end of a form closes the
 * one that is open. What was opened inside of it stays open.
 */
export function read(html: string): Element[] {
  const all: Element[] = [];
  const open: Element[] = [];
  let form: Element | undefined;
  for (const [token, end, tag, rest = ''] of html.matchAll(
    /<(\/?)([a-z]\w*)([^>]*)>|<!.*?>|[^<]+/g,
  )) {
    if (tag === undefined) {
      if (!token.startsWith('<')) for (const one of around(open.at(-1))) one.text += plain(token);
    } else if (end) {
      const at = open.findLastIndex((one) => (tag === 'form' ? one === form : one.tag === tag));
      if (at >= 0) open.splice(at, tag === 'form' ? 1 : open.length);
      if (tag === 'form') form = undefined;
    } else if (tag !== 'form' || !form) {
      const parent = open.at(-1);
      const about = Object.fromEntries(
        [...rest.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([, name = '', value = '']) => [
          name,
          plain(value),
        ]),
      );
      const element: Element = { tag, about, parent, form: undefined, text: '' };
      if (tag === 'form') form = element;
      else element.form = form ?? closest('form', parent);
      all.push(element);
      if (!NEVER_CLOSED.has(tag)) open.push(element);
    }
  }
  return all;
}

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();

/** One window with the page. */
export class Visitor {
  #page: Element[] = [];
  readonly #address: string;

  constructor(address: string) {
    this.#address = address;
  }

  async open(): Promise<void> {
    await this.#show(await fetch(this.#address));
  }

  async #show(answer: Response): Promise<void> {
    this.#page = read(await answer.text());
  }

  /** The list as a person reads it. A thing with a tick has ✓ in front of it. */
  get list(): string[] {
    return this.#page
      .filter((one) => one.tag === 'label' && closest('li', one))
      .map(
        (label) =>
          `${this.#tickOf(label).about.checked === undefined ? '' : '✓ '}${tidy(label.text)}`,
      );
  }

  /** All words of the page. */
  get text(): string {
    return tidy(this.#page.find((one) => one.tag === 'main')?.text ?? '');
  }

  #tickOf(label: Element): Element {
    return this.#one((one) => one.about.type === 'checkbox' && one.parent === label, 'tick');
  }

  #one(is: (element: Element) => boolean, what: string): Element {
    const found = this.#page.find(is);
    if (!found) throw new Error(`The page has no ${what}. It says: ${this.text}`);
    return found;
  }

  write(field: string, text: string): void {
    this.#one((one) => one.about.name === field, `field "${field}"`).about.value = text;
  }

  /** Sets the tick of a thing, or takes it away. */
  tick(thing: string): void {
    const label = this.#one((one) => one.tag === 'label' && tidy(one.text) === thing, thing);
    const { about } = this.#tickOf(label);
    if (about.checked === undefined) about.checked = '';
    else delete about.checked;
  }

  /** Presses a button of the page, or the one in the row of a thing. */
  async press(words: string, thing?: string): Promise<void> {
    const button = this.#one(
      (one) => {
        const row = closest('li', one);
        const label = this.#page.find(
          (other) => other.tag === 'label' && closest('li', other) === row,
        );
        const isThere = thing === undefined ? !row : row && label && tidy(label.text) === thing;
        return one.tag === 'button' && tidy(one.text) === words && Boolean(isThere);
      },
      `button "${words}"${thing === undefined ? '' : ` for "${thing}"`}`,
    );
    // A button without a form does nothing.
    if (!button.form) return;
    const fields = this.#page
      .filter((one) => one.form === button.form && (one.tag === 'input' || one === button))
      .filter(
        ({ about }) => about.name && (about.type !== 'checkbox' || about.checked !== undefined),
      )
      .map(({ about }): [string, string] => [about.name ?? '', about.value ?? '']);
    const target = button.about.formaction ?? button.form.about.action ?? '/';
    const body = new URLSearchParams(fields);
    await this.#show(await fetch(new URL(target, this.#address), { method: 'POST', body }));
  }
}

/** Starts the page as a person does, lets somebody use it, and ends it. */
export async function visit(
  project: string,
  use: (window: Visitor, another: Visitor) => Promise<void>,
): Promise<void> {
  const server = spawn(process.execPath, [join(project, 'src/index.js')], {
    cwd: project,
    env: { ...process.env, PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
    windowsHide: true,
  });
  const ended = new Promise((resolve) => server.once('close', resolve));
  try {
    const address = await new Promise<string>((resolve, reject) => {
      server.once('error', reject);
      server.once('exit', () => {
        reject(new Error('The server ended and gave no address.'));
      });
      server.stdout.setEncoding('utf8');
      let said = '';
      server.stdout.on('data', (text: string) => {
        said += text;
        const found = /(http:\S+)\n/.exec(said)?.[1];
        if (found) resolve(found);
      });
    });
    const windows = [new Visitor(address), new Visitor(address)] as const;
    await windows[0].open();
    await use(...windows);
  } finally {
    server.kill();
    await ended;
  }
}
