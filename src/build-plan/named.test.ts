import { describe, expect, it } from 'vitest';
import { hiding, hidingNamed } from './hide.js';
import { readNames } from './named.js';

/** What is left of a line, and in which lines of the file nobody can tell the value. */
function look(text: string, line: string, names = ['PIN']) {
  const { named, unclear } = readNames(text, names);
  // The commit has every word, so nothing else hides one.
  const hide = hiding([{ from: 'x', text, isFile: true }], named, [text, line]);
  return { shown: hide(line), lines: [...new Set(unclear.map((one) => one.line))] };
}

describe('a value is certain when its form means the same in every kind of file', () => {
  it.each([
    ...['PIN=123', 'export PIN=123', 'PIN=123 # old', 'PIN=123 ; old', 'PIN=123;X=1', '#PIN=123'],
    ...['PIN = 123', 'PIN = 123;', 'PIN = 123, x', 'pin=123\r\n'],
    ...[
      'PIN="123"',
      "PIN='123' # old",
      '$pin = "123";',
      "'PIN' => '123',",
      'PIN := `123`',
      '(PIN="123")',
    ],
    ...[
      'PIN = """123"""',
      "PIN = '''123'''",
      '{"PIN": "123", "x": 1}',
      '{PIN: "123"}',
      '<a PIN="123" x="1"/>',
    ],
    ...[
      '{"PIN":123,"x":1}',
      '{"a":["b",{"PIN":["123"]}]}',
      'a:\n  PIN:\n  - 123\n',
      'PIN: |\n  123\n',
    ],
    ...[String.raw`A="{\"PIN\": \"123\"}"`, '// old\nPIN: 123\n'],
    // Nothing else of these lines is a value. Only the first word of a note says so, or a sign behind the name.
    ...[
      '# The PIN of the till\nPIN=123',
      'PIN=123 # the PIN',
      '; PIN\nPIN=123',
      '// A PIN\nPIN=123',
    ],
  ])('%j', (text) => {
    const line = 'signed in with pin 123 for $5';
    expect(look(text, line)).toEqual({
      shown: 'signed in with pin [secret PIN] for $5',
      lines: [],
    });
  });

  it.each([
    ['PIN=123 x', '123 x y', '[secret PIN] y'],
    ['PIN=the shop # old', 'of the shop', 'of [secret PIN]'],
    ['PIN: the shop', 'the 1 of the shop', 'the 1 of [secret PIN]'],
    ['PIN="the shop"', 'the 1 of the shop', 'the 1 of [secret PIN]'],
    ['PIN=a%2Fb', 'got a/b', 'got [secret PIN]'],
    ['PIN="a/b%20"', 'got a/b.', 'got [secret PIN].'],
    [String.raw`{"PIN": "it's \"ok\""}`, 'got it\'s "ok"', 'got [secret PIN]'],
    ['PIN="ab\\ncd"', 'cd', '[secret PIN]'],
    ['PIN="ab\ncd" # old', 'cd of ab', '[secret PIN] of [secret PIN]'],
    ['PIN: 0123', 'got 123 and 0123', 'got [secret PIN] and [secret PIN]'],
    ['{"PIN": 1.50}', 'got 1.5', 'got [secret PIN]'],
    ['PIN: true', 'it is true', 'it is [secret PIN]'],
  ])('%j, also when it has more words, or is printed in another form', (text, line, shown) => {
    expect(look(text, line)).toEqual({ shown, lines: [] });
  });

  it.each([
    'PIN=',
    'PIN=\nX=1',
    'PIN=""',
    '{"PIN": ""}',
    '{"PIN": null}',
    'PIN: ~',
    '# My PIN',
    '',
  ])('or when there is none: %j', (text) => {
    expect(readNames(text, ['PIN'])).toEqual({ named: [], unclear: [] });
  });
});

describe('otherwise the person is told in which line it stands', () => {
  it.each<[string, string, number[]]>([
    // The value is somewhere else, or only a part of what stands there.
    ['a default', 'export PIN=${PIN:-123}', [1]],
    ['another variable', 'BASE=123\nPIN=${BASE}', [2]],
    ['another variable of Windows', 'set PIN=%BASE%', [1]],
    ['another variable in quotes', 'PIN="$BASE"', [1]],
    ['a template', 'PIN: "{{ base }}"', [1]],
    ['the name of something in a program', 'PIN = BASE', [1]],
    ['a program', "exports.PIN = process.env.PIN || '123'", [1]],
    ['a text of two parts', 'PIN = "12" + "3"', [1]],
    ['a text that goes on in the next line', "PIN = '12'\n  + '3'", [1]],
    ['a quote inside of quotes', String.raw`PIN="12\"3"`, [1]],
    ['a text of two parts for a shell', `PIN=1'2'3`, [1]],
    ['a backslash for a shell', String.raw`PIN=1\23`, [1]],
    ['a break of a line behind a backslash', 'PIN=\\\n123', [1]],
    ['the home folder', 'PIN=~/pin', [1]],
    ['the name of something in a call', 'shop = dict(\n    pin=BASE\n)', [2]],
    ['something else on the same line', 'PIN: 7 OTHER=1', [1]],
    ['a program that only looks like YAML', '{\n  PIN: base,\n  X: "a" + "b",\n}', [2]],
    ['a type', 'PIN: str = "123"', [1]],
    ['a note that YAML does not know', 'PIN: 123 // old', [1]],
    ['more behind a comma', 'PIN: 123, x', [1]],
    ['a number that goes on', 'PIN: 12\n  (45', [1]],
    ['an anchor', 'a: &x 123\nPIN: *x', [2]],
    ['a tag', 'PIN: !file 123', [1]],
    ['more names behind it', 'PIN:\n  123: admin', [1]],
    ['nothing that YAML knows', 'PIN:\n// 123', [1]],
    ['brackets', 'PIN=(test)', [1]],
    ['no sign', 'machine x login me pin 123', [1]],
    ['no sign in a command', '#define PIN 123', [1]],
    ['XML', '<add key="PIN" value="123"/>', [1]],
    ['XML with a note', '<!-- set PIN=... here -->\n\n<PIN>123</PIN>', [1, 3]],
    ['an entry of a list', '- name: PIN\n  value: "123"', [1]],
    ['a note with a sign', 'PIN=417\n# PIN: the old one', [2]],
    ['nothing but a note', 'PIN= # fill in', [1]],
  ])('%s', (_, text, lines) => {
    expect(look(text, '').lines).toEqual(lines);
  });

  it.each([
    ['ACCOUNT={"user":"shop","password":"test"}', '{"user":"shop","password":"test"}'],
    ['ACCOUNT={"user":"shop"}', String.raw`{\"user\":\"shop\"}`],
    ['ACCOUNT=(test)', '(test)'],
    ['ACCOUNT = test', 'test'],
    ['"cmd": "env ACCOUNT=test"', 'test'],
    [String.raw`A="x\nACCOUNT=test"`, 'test'],
    ['ACCOUNT=a$b"c ; old', 'a$b"c'],
    ['ACCOUNT=!$%&', '!$%&'],
    ['ACCOUNT: test ; x', 'test'],
    ['ACCOUNT: 123 // old', '123'],
    ['ACCOUNT: 123, x', '123'],
  ])('and what stands right behind the name is hidden all the same: %s', (text, value) => {
    const { shown, lines } = look(text, `got ${value}: 1`, ['ACCOUNT']);
    expect([shown, lines]).toEqual(['got [secret ACCOUNT]: 1', [1]]);
  });

  it.each(['PIN= # fill in', 'PIN=${BASE}', 'PIN= // later', 'PIN={', 'PIN = [', '# === PIN ==='])(
    'but never a sign that only stands between: %s',
    (text) => {
      const line = 'test #1 failed, see https://example.com/a, {[1]} === $5';
      expect(look(text, line).shown).toBe(line);
    },
  );
});

describe('keeps all values that begin alike', () => {
  const value = (database: string) => `Server=localhost;Database=${database};Password=test`;
  const shop = value('shop');
  const other = value('shop_test');

  it.each([
    ['two names', `PIN=${shop}\nTOKEN=${other}`, 'TOKEN'],
    ['one name twice', `#PIN=${shop}\nPIN=${other}`, 'PIN'],
  ])('%s', (_, text, name) => {
    for (const [line, by] of [
      [shop, 'PIN'],
      [other, name],
    ] as const)
      expect(look(text, `cannot open ${line}.`, ['PIN', 'TOKEN']).shown).toBe(
        `cannot open [secret ${by}].`,
      );
  });

  it('with words behind the first one, and however long', () => {
    const long = `Bearer ${'word '.repeat(300)}test`;
    const text = `PIN=Bearer test\nTOKEN=Bearer something-longer\nOTHER=${long}`;
    for (const [line, name] of [
      ['Bearer test', 'PIN'],
      ['Bearer something-longer', 'TOKEN'],
      [long, 'OTHER'],
    ] as const)
      expect(look(text, `got ${line}`, ['PIN', 'TOKEN', 'OTHER']).shown).toBe(
        `got [secret ${name}]`,
      );
  });

  it('also when they overlap, or one goes on where another one ends', () => {
    const { named } = readNames('PIN=aba\nTOKEN=bab\nOTHER=x1\nMORE=1y2', [
      'PIN',
      'TOKEN',
      'OTHER',
      'MORE',
    ]);
    const hide = hidingNamed(named);
    expect(hide('<abab>')).toBe('<[secret PIN]>');
    expect(hide('<x1y2>')).toMatch(/^<\[secret (?:OTHER|MORE)\]>$/);
  });
});

it('reads a text once, also when somebody asks again', () => {
  const text = `{"PIN": "123", "token": 1.50}`;
  expect(readNames(text, ['PIN', 'TOKEN'])).toBe(readNames(text, ['PIN', 'TOKEN']));
  expect(readNames(text, ['PIN'])).not.toBe(readNames(text, ['PIN', 'TOKEN']));
});

it('looks at each place once, also when all of a large file is on one line', () => {
  const pieces = [
    'PIN=1 ',
    '"PIN": 1, ',
    'PIN',
    'PIN="1 ',
    String.raw`PIN=\" `,
    'PIN=1 x ',
    "'PIN', ",
  ];
  for (const piece of pieces)
    for (const end of ['', '\n']) {
      const text = (piece + end).repeat(40_000 / piece.length);
      expect(look(text, text.split('\n', 1)[0] ?? '').shown.length).toBeGreaterThan(0);
    }
  // Every value is another one.
  const all = Array.from({ length: 4000 }, (_, i) => `PIN=a${i * 7} x\\`).join(' ');
  expect(look(all, all).shown).toBe('PIN=[secret PIN]');
});
