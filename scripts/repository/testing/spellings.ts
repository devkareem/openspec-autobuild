// Everything private that the tests use, every way to write it that CONTRIBUTING.md promises, and what can
// stand around it. The tests go through all combinations, because each review found one that was missing.
//
// All of it is made up, and put together from pieces, so that the search does not stop at its own tests.

export const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

/** The same signs in every run, so that a failure can be repeated. */
export function made(seed: number, length: number, signs = LETTERS): string {
  let state = seed * 7919 + 1;
  return Array.from({ length }, () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return signs[Math.floor((state / 2 ** 32) * signs.length)];
  }).join('');
}

export const HEX = '0123456789abcdef';

/** The list of names that finds all of THINGS that are names. */
export const NAMES = 'Blue Heron\nSmith & Sons\nMüller\nCafé Größe\n田中太郎\nЦапля\n';

export const THINGS: Record<string, string> = {
  'a name': 'Blue Heron',
  'a name with a sign': 'Smith & Sons',
  'a name with an accent': 'Müller',
  'a name with several accents': 'Café Größe',
  'a Japanese name': '田中太郎',
  'a Russian name': 'Цапля',
  'a mail address': ['maria', 'heron.com'].join('@'),
  'a long mail address': ['maria_b.lopez+news', 'mail.blue-sky.co.uk'].join('@'),
  'a home folder of Linux': ['', 'home', 'maria', 'shop'].join('/'),
  'a home folder of macOS': ['', 'Users', 'maria', 'shop'].join('/'),
  'a home folder of Windows': ['C:', 'Users', 'maria', 'shop'].join('\\'),
  'a key': ['ghp', made(3, 36)].join('_'),
  'a key of nobody': ['qqz', made(4, 40)].join('_'),
};

const each = (text: string, write: (sign: string, code: number) => string) =>
  Array.from(text, (sign) => write(sign, sign.codePointAt(0) ?? 0)).join('');
const special = (sign: string) => !/[\w .:-]/.test(sign);
const hex = (code: number, length: number) => code.toString(16).padStart(length, '0');
const bytes = (sign: string, write: (byte: number) => string) =>
  [...Buffer.from(sign, 'utf8')].map(write).join('');

/** Programs write a text in these ways by themselves. */
export const SPELLINGS: Record<string, (text: string) => string> = {
  'as it is': (text) => text,
  'in a link': (text) => encodeURIComponent(text),
  'in a link, with every sign as a code': (text) =>
    each(text, (sign) => bytes(sign, (byte) => `%${hex(byte, 2).toUpperCase()}`)),
  'in a link inside of a link': (text) => encodeURIComponent(encodeURIComponent(text)),
  'in JSON': (text) => JSON.stringify(text).slice(1, -1),
  'in JSON for old programs': (text) =>
    JSON.stringify(text)
      .slice(1, -1)
      .replace(/[^\x20-\x7e]/g, (sign) => `\\u${hex(sign.charCodeAt(0), 4)}`),
  'in JSON inside of JSON': (text) =>
    JSON.stringify(
      JSON.stringify(text).replace(/[^\x20-\x7e]/g, (sign) => `\\u${hex(sign.charCodeAt(0), 4)}`),
    ).slice(3, -3),
  'in HTML': (text) =>
    text.replace(
      /[&<>"üéöß@ ]/g,
      (sign) =>
        ({
          '&': '&amp;',
          ü: '&uuml;',
          é: '&eacute;',
          ö: '&ouml;',
          ß: '&szlig;',
          '@': '&commat;',
          ' ': '&nbsp;',
        })[sign] ?? sign,
    ),
  'in HTML, with numbers': (text) =>
    each(text, (sign, code) => (special(sign) ? `&#${code};` : sign)),
  'in HTML, with other numbers': (text) =>
    each(text, (sign, code) => (special(sign) ? `&#x${hex(code, 1)};` : sign)),
  'in Markdown': (text) => text.replace(/[_*@+.&-]/g, (sign) => `\\${sign}`),
  'in code, as bytes': (text) =>
    each(text, (sign) => (sign > '~' ? bytes(sign, (byte) => `\\x${hex(byte, 2)}`) : sign)),
  'in the output of Git': (text) =>
    each(text, (sign) => (sign > '~' ? bytes(sign, (byte) => `\\${byte.toString(8)}`) : sign)),
  'with accents of their own': (text) => text.normalize('NFD'),
  'with signs of double width': (text) =>
    each(text, (sign, code) =>
      code > 0x20 && code < 0x7f ? String.fromCharCode(code + 0xfee0) : sign,
    ),
};

/** What can stand around it. The dots are the place of the text. */
export const PLACES = [
  '…',
  'for …, and',
  'for ….',
  '…: x',
  '…; x',
  '…!',
  '…?',
  '_…_',
  '__…__',
  '*…*',
  '**…**',
  '~~…~~',
  '`…`',
  '"…"',
  "'…'",
  '<…>',
  '<p>…</p>',
  '(…)',
  '[…]',
  '{…}',
  '|…|',
  'x=…',
  'x="…"',
  'x:…',
  'x: …',
  '{"x":"…"}',
  '- …\n',
  '> …\n',
  '// …',
  '#…',
  '…#x',
  '…_x',
  '\t…\t',
  '\u001b[32m…\u001b[0m',
];

export const at = (place: string, text: string) => place.replace('…', () => text);
