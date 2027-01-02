// Random files with names under "secrets" in them, in any form. Each value is hidden, or the person is told in which
// line nobody can read it. The commit has every word, so nothing else hides one.
import { parseEnv } from 'node:util';
import { expect, it } from 'vitest';
import { isMap, isScalar, parseAllDocuments, visit } from 'yaml';
import { random } from '../../test/random.js';
import { hiding } from './hide.js';
import { readNames } from './named.js';

type Random = ReturnType<typeof random>;
type Form = (name: string, value: string) => string;

/** How people write a value, each on one line. In some of them, it only stands there by the way. */
const LINES: Form[] = [
  (name, value) => `${name}=${value}`,
  (name, value) => `export ${name}="${value}"`,
  (name, value) => `#${name} = '${value}'`,
  (name, value) => `OTHER=1; ${name}=${value}; MORE=2`,
  (name, value) => `env ${name}=${value} MORE=2 node shop.js`,
  (name, value) => `${name} := ${value};`,
  (name, value) => `${name}: ${value}`,
  (name, value) => `$all = ['${name}' => '${value}', 'more' => 2];`,
  (name, value) => `<add ${name}="${value}" more="2"/>`,
  (name, value) => `<add key="${name}" value="${value}"/>`,
  (name, value) => `shop.${name.toLowerCase()}=${value}`,
  (name, value) => `SHOP_JSON={"a":{"${name}":"${value}"}}`,
  (name, value) => `SHOP_JSON=${JSON.stringify(JSON.stringify({ [name]: [value] }))}`,
  (name, value) => `export ${name}=\${${name}:-${value}}`,
  (name, value) => `exports.${name} = process.env.${name} || '${value}'`,
  (name, value) => `${name} = base ? '${value}' : ''`,
  (name, value) => `${name}: str = "${value}"`,
  (name, value) => `${name} = """${value}"""`,
  (name, value) => `set "${name}=${value}"`,
  (name, value) => `$env:${name} = '${value}'`,
  (name, value) => `#define ${name} "${value}"`,
  (name, value) => `ENV ${name} ${value}`,
  (name, value) => `machine example.com ${name} ${value}`,
];
/** What a person writes behind it. */
const BEHIND = ['', ' # the old one', ' ; the old one', ';', ' // old', '\t# x', ' OTHER=1', ', x'];
/** Whole files. */
const FILES: Form[] = [
  (name, value) => JSON.stringify({ shop: [{ [name]: value, more: 2 }] }),
  (name, value) => JSON.stringify({ [name.toLowerCase()]: [value, { more: value }] }, null, 2),
  (name, value) => `shop:\n  ${name}: "${value}" # the old one\n  more: 2\n`,
  (name, value) => `${name}:\n  - first: "${value}"\n`,
  (name, value) => `- name: ${name}\n  value: "${value}"\n`,
  (name, value) => `<!-- set ${name}=... here -->\n<${name}>${value}</${name}>\n`,
  (name, value) => `BASE="${value}"\n${name}=\${BASE}\n`,
  (name, value) => `${name} =\n  '${value}'\n`,
];

/** The last ones are only certain in quotes. */
const WORDS = ['123', '7', 'test', 'the', 'a1!', '$9x', 'x-y', '0042', 'ü1', 'https://x1/%20a'];
const VALUES = [...WORDS, 'shop test', 'a;b', 'p#q'];
const SECRETS = ['PIN', 'Token'];

const without = (line: string) => line.replace(/\[secret[^\]]*\]/g, '');

function live(seed: number): void {
  const r = random(seed);
  const parts: { name: string; value: string; text: string; line: number }[] = [];
  let count = 1;
  const add = (form: Form, values: readonly string[], behind = '') => {
    const [name, value] = [r.pick(SECRETS), r.pick(values)];
    const text = form(name, value) + behind;
    parts.push({ name, value, text, line: count });
    count += text.split('\n').length;
  };
  if (r.whole(3)) for (let i = 0; i <= r.whole(4); i++) add(r.pick(LINES), WORDS, r.pick(BEHIND));
  else add(r.pick(FILES), VALUES);
  const text = parts.map((part) => part.text).join(r.pick(['\n', '\r\n']));
  const { named, unclear } = readNames(text, SECRETS);
  const hide = hiding([{ from: 'x', text, isFile: true }], named, [text, ...VALUES]);
  const about = `seed ${seed}: ${JSON.stringify({ text, named, unclear }, null, 1)}`;
  for (const { name, value, text: own, line } of parts) {
    const last = line + own.split('\n').length;
    if (unclear.some((one) => one.name === name && one.line >= line && one.line < last)) continue;
    for (const printed of [`<< ${value} >>`, `-p${value}`, JSON.stringify({ x: value })]) {
      const left = without(hide(printed));
      expect(left.includes(value), `${name} ${value} is left in ${left}\n${about}`).toBe(false);
    }
  }
  // Whatever is found, no sign is hidden that only stands between words.
  const signs = '# :// . / {} [] $ () == ; , - "" \'\'';
  expect(hide(signs), about).toBe(signs);
}

/** What can stand around a name, without any sense. */
const FRONT = [
  '',
  '',
  'export ',
  '# ',
  '  ',
  '- ',
  'A=1; ',
  'X=',
  '"',
  '{',
  'a: ',
  'X: {',
  '// ',
  'B\n',
];
const SIGNS = ['=', '=', ': ', ': ', ':', ' = ', '": ', "': ", ' ', '', ' := ', '= ', '==', '+='];
const ANY = [
  ...['123', 'test', 'a1', '7', 'the', 'ü1', '0', '12', '.5', 'true', 'null', '%41', '&amp;'],
  ...[
    '"',
    '"',
    "'",
    '`',
    '#',
    ';',
    ',',
    '$',
    '{',
    '}',
    '[',
    ']',
    '(',
    ')',
    '\\',
    String.raw`\n`,
    String.raw`\"`,
  ],
  ...[' ', ' ', '//', ':', '=', '-', '.', '%', '&', '|', '*', '!', '~', '@', '/', '<', '>'],
  ...['\n', '\n  ', '\n- ', '\t'],
];

/** What real programs take for the value of this name. */
function valuesFor(text: string, name: string): string[] {
  const is = (key: unknown) => String(key).toLowerCase() === name.toLowerCase();
  const found = Object.entries(parseEnv(text)).flatMap(([key, value]) => (is(key) ? value : []));
  const all = (value: unknown): unknown[] =>
    typeof value === 'object' && value !== null ? Object.values(value).flatMap(all) : [value];
  for (const document of parseAllDocuments(text)) {
    if (document.errors.length) continue;
    visit(document, {
      Pair: (_, { key, value }) => {
        if (!isScalar(key) || !is(key.value)) return;
        if (isScalar(value)) found.push(...all(value.value).map(String));
        // The names in it could be the secret too, so nobody may say that it is certain.
        else if (isMap(value)) found.push('\0');
      },
    });
  }
  return found.flatMap((value) => (value ?? '').split('\n').map((line) => line.trim()));
}

/** The name with a sign behind it, and then anything. */
function liveOfReaders(r: Random, seed: number): void {
  const end = Array.from({ length: r.whole(7) }, () => r.pick(ANY)).join('');
  const text = `${r.pick(FRONT)}PIN${r.pick(SIGNS)}${end}${r.pick(['', '', '\nX=1'])}`;
  const { named, unclear } = readNames(text, ['PIN']);
  if (unclear.length) return;
  const values = valuesFor(text, 'PIN').filter((one) => /[\p{L}\p{N}\0]/u.test(one));
  const hide = hiding([{ from: 'x', text, isFile: true }], named, [text, ...values]);
  for (const value of values.filter((one) => one !== 'null'))
    expect(
      without(hide(`<< ${value} >>`)).includes(value),
      `seed ${seed}: ${JSON.stringify({ text, value, named })}`,
    ).toBe(false);
}

const COUNT = Number(process.env.LIVES ?? 300);
const FIRST = Number(process.env.SEED ?? Math.floor(Math.random() * 1e9));

it('hides every value of a name, or says in which line nobody can read it', () => {
  for (let i = 0; i < COUNT; i++) live(FIRST + i);
});

it('and so does every value that Node or YAML read, whatever stands there', () => {
  for (let i = 0; i < COUNT; i++) {
    const r = random(FIRST + i);
    for (let times = 0; times < 20; times++) liveOfReaders(r, FIRST + i);
  }
});
