import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { root } from '../../test/helpers.js';
import { privateKeyOf } from '../../test/private-key.js';
import { run } from '../programs/index.js';
import { hiding } from './hide.js';
import { valueOf, type Named } from './named.js';

// In parts, because the search before a push takes each of them for a real password.
const at = (start: string, word: string, end: string) => [start, `${word}@${end}`].join(':');
/** What hides everything of one settings file. */
const from = (text: string, commit: string[] = [], named: Named[] = []) =>
  hiding([{ from: '.env', text, isFile: true }], named, commit);

/** Every place in which a check can print something. */
const printed = (word: string): string[] => [
  ...[
    word,
    `got ${word}.`,
    `x${word}y`,
    `connecting with ${word} now`,
    `password ........ ${word}`,
  ],
  ...[`{ user: 'me', password: '${word}' }`, JSON.stringify({ password: { value: word } })],
  JSON.stringify({ text: JSON.stringify({ db: { password: [word] } }) }),
  ...[`mysql -uroot -p${word}`, `FAIL src/${word}.test.ts`, `│ password │ '${word}' │`],
  ...[at('postgres://me', word, 'localhost/shop'), `https://${word}@example.com/x.git`],
  at('postgres://me', encodeURIComponent(word), 'localhost/shop'),
  `<a b="${word.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')}"/>`,
  `<a b="${Array.from(word, (sign) => `&#${sign.codePointAt(0) ?? 0};`).join('')}"/>`,
  // A sign that counts as two is written as two in JSON.
  Array.from({ length: word.length }, (_, i) => word.charCodeAt(i).toString(16).padStart(4, '0'))
    .map((code) => `\\u${code}`)
    .join(''),
];

describe('hides what a file of the person has, wherever it stands there', () => {
  it.each<[string, string, string]>([
    ['behind a name', 'DB_PASSWORD=Kiwi!24', 'Kiwi!24'],
    ['behind a name that goes on', 'DB_PASSWORD_TEST=Kiwi!24', 'Kiwi!24'],
    ['behind a name that nobody knows', 'SHOP_THING=Kiwi!24', 'Kiwi!24'],
    ['behind a name that says something else', '{"host": {"admin": "Kiwi!24"}}', 'Kiwi!24'],
    ['in a list', 'password: ["x", "Kiwi!24"]', 'Kiwi!24'],
    ['on a line of its own', '- name: DB_PASSWORD\n  value: Kiwi!24\n', 'Kiwi!24'],
    ['alone in a file', 'Plum!25', 'Plum!25'],
    ['alone in a file from Windows', 'Plum!25\r\n', 'Plum!25'],
    ['behind a space', 'machine example.com login me password Kiwi!24', 'Kiwi!24'],
    ['before a comment', 'customer: Pineapple # the old one', 'Pineapple'],
    ['in braces', 'shop: {customer: Pineapple, port: 1}', 'Pineapple'],
    ['in a line that is commented out', '# DB_PASSWORD=Kiwi!24', 'Kiwi!24'],
    ['behind a backslash', String.raw`LOGIN=corp\new7made9upX`, 'new7made9upX'],
    ['in a shared folder', String.raw`DROP=\\server\drop\Zq7made9upX`, 'Zq7made9upX'],
    ['in the place of a user', 'REPO=https://Zq7made9upX@example.com/x.git', 'Zq7made9upX'],
    ['behind a user', at('URL=postgres://me', 'made-up-1', 'localhost/shop'), 'made-up-1'],
    ['behind a user with an "@"', at('URL=smtp://me@example.com', 'x/y@1?z', 'h'), 'x/y@1?z'],
    ['in the path of an address', 'HOOK=https://example.com/T1/Zq7made9upX', 'Zq7made9upX'],
    ['in a connection string', 'DB=Server=x;Password=made up 1;Encrypt=true', 'made up 1'],
    ['in a text of 400 letters', `{"note":"${'word '.repeat(80)}Mango"}`, 'Mango'],
    ['in JSON', String.raw`{"a":"ma\"de\\\u002Bup\/1"}`, String.raw`ma"de\+up/1`],
    ['in JSON in JSON', JSON.stringify({ a: JSON.stringify({ b: 'x"y\\z' }) }), 'x"y\\z'],
    ['in an address', at('URL=x://me', 'ab%2Fcd%21', 'host'), 'ab/cd!'],
    ['in an address in JSON', String.raw`{"url":"x:\/\/me:ab%2Fc%C3%BC!@h"}`, 'ab/cü!'],
    ['in XML', '<add thing="ab&amp;1&#x21;&lt;"/>', 'ab&1!<'],
    ['in an address in an address', 'URL=x://h?next=y%3A%2F%2Fme%3Aab%252Fc%25C3%25BC!', 'ab/cü!'],
    [
      'in XML in XML',
      '<a b="&lt;add thing=&quot;ab&amp;amp;1&amp;#x21;&amp;lt;&quot;/&gt;"/>',
      'ab&1!<',
    ],
    ['in XML with a sign that counts as two', '<a b="&#128293;x&#128293;1"/>', '🔥x🔥1'],
    ['in a text of another program', String.raw`x = 'gr\xf6\xdfe7'`, 'größe7'],
  ])('%s', (_, text, secret) => {
    const hide = from(text);
    for (const line of [...printed(secret), ...text.trimEnd().split('\n')]) {
      expect(hide(line)).not.toContain(secret);
      expect(hide(line), line).toContain('[secret in .env, line ');
    }
    expect(hide(secret)).toMatch(/^\[secret in \.env, line \d\]$/);
  });

  it.each([
    ...['root', '4711', 'a1!b2', 'shop_development', 'Kim & Co', 'The Shop, Berlin', 'größe'],
    // In plain, these have only three signs.
    ...['$^/\\', '\\):<'],
    ...['correct horse battery staple', 'ab!?', '!$%&/()=?', "it's", 'a b c', 'パスワード'],
    ...['550e8400-e29b-41d4-a716-446655440000', '+abcd9efgh/==', 'aBcDqWxYzKvRtMn'],
  ])('whatever it looks like: %s', (secret) => {
    const hide = from(`PORT=1\nTHING=${secret}\n`);
    for (const line of printed(secret)) {
      expect(hide(line)).not.toContain(secret);
      // In another form, nobody would see the secret itself there anyway.
      expect(hide(line), line).toContain('[secret in .env, line 2]');
    }
    expect(hide(`got "${secret}"`)).toBe('got "[secret in .env, line 2]"');
  });

  it('also when each of its words is in the commit, but not all of them in this order', () => {
    const hide = from('THING=shop-test-1', ['shop test 1 mysql root uroot p THING test-1']);
    expect(hide('mysql -uroot -pshop-test-1')).toBe('mysql -uroot -p[secret in .env, line 1]');
    expect(hide('shop-test-100')).toBe('[secret in .env, line 1]00');
    for (const line of ['the shop test 1', 'test-1 of shop', 'shop_test_1'])
      expect(hide(line)).toBe(line);
  });

  describe('also when a program has cut it', () => {
    const LONG = ['MadeUp1', 'MadeUp2', 'MadeUp3', 'MadeUp4abcd'].join('');
    const address = at('postgres://shop', LONG, 'localhost/shop_dev');
    const named = valueOf('DATABASE_URL', address);

    it.each([
      ['the message of a test', `expected 'postgres://shop:${LONG.slice(0, 21)}…' to include 'x'`],
      ['its beginning', `token ${LONG.slice(0, 4)}...`],
      ['its end', `token ...${LONG.slice(-4)}`],
      ['some signs of both', `token ${LONG.slice(0, 7)}***${LONG.slice(-5)}`],
      ['what follows a letter of an option', `mysql -p${LONG.slice(0, 9)}…`],
    ])('such as %s', (_, line) => {
      const passed = [{ from: 'DATABASE_URL', text: address, isFile: false }];
      for (const hide of [
        from(`DATABASE_URL=${address}`, ['postgres shop']),
        hiding(passed, named, ['postgres shop']),
      ])
        expect(hide(line)).not.toMatch(/Made|Up\d|abcd/);
    });

    it('in the middle, for a new line', () => {
      const hide = from(`DATABASE_URL=${address}`);
      for (let i = 4; i <= LONG.length - 4; i++)
        for (const line of [`  ${LONG.slice(0, i)}`, LONG.slice(i), `${LONG.slice(i)} is wrong`])
          expect(hide(line)).toMatch(/^ *\[secret in \.env, line 1\](?: is wrong)?$/);
    });

    it('but not letters that two ordinary words have in common', () => {
      const hide = from('# Commit the example settings for production, never in development');
      for (const line of [
        'a common sample',
        'however, testing the assertion',
        'level 3, statement',
      ])
        expect(hide(line)).toBe(line);
      expect(hide('the settings, the setting')).toBe(
        'the [secret in .env, line 1], the [secret in .env, line 1]',
      );
    });
  });

  describe('also when letters were lost in another encoding', () => {
    // As cmd and the older PowerShell write them in Western Europe.
    const CMD: Record<string, number> = { ä: 0x84, ö: 0x94, ü: 0x81, ß: 0xe1, é: 0x82, ñ: 0xa4 };
    const inCmd = (text: string) =>
      Buffer.from(Array.from(text, (sign) => CMD[sign] ?? sign.charCodeAt(0))).toString();
    const inWindows = (text: string) => Buffer.from(text, 'latin1').toString();
    const twice = (text: string) => Buffer.from(text).toString('latin1');

    it.each(['Schlüsselbund', 'Käsebrötchen', 'Grüße2024geheim', 'für5', 'ñandú-é7', 'größe'])(
      '%s',
      (word) => {
        const hide = from(`THING=${word}`, ['THING login with of']);
        for (const write of [inCmd, inWindows, twice, (text: string) => inCmd(twice(text))])
          expect(hide(write(`login with ${word} of ${word}.`))).toBe(
            'login with [secret in .env, line 1] of [secret in .env, line 1].',
          );
        const always = from('', [word], valueOf('THING', word));
        expect(always(inWindows(`login with ${word}.`))).toBe('login with [secret THING].');
      },
    );

    it('and a word of the commit stays readable there too', () => {
      const hide = from('THING=größe', ['die größe']);
      for (const line of ['die größe', inCmd('die größe'), '✓ die test'])
        expect(hide(line)).toBe(line);
    });
  });

  it('and says where it stands, and for a variable its name', () => {
    const text = `A=1\nB=https://Zq7made9upX@example.com\n\nC="x\\nZq7made9upX2"\n`;
    const all = [
      { from: 'a/.env', text, isFile: true },
      { from: 'SHOP_OWNER', text: 'Somebody\nBerlin', isFile: false },
    ];
    const hide = hiding(all, [], []);
    expect(hide('Zq7made9upX Zq7made9upX2, Berlin')).toBe(
      '[secret in a/.env, line 2] [secret in a/.env, line 4], [secret SHOP_OWNER]',
    );
    // What overlaps is one piece, and is named after its longest part.
    expect(hide('see https://Zq7made9upX@example.com Zq7made9upX2')).toBe(
      'see [secret in a/.env, line 2] [secret in a/.env, line 4]',
    );
  });

  it('and nothing else of a line, whatever signs are in it', () => {
    const hide = from('A=Zq7made9upX');
    for (const before of [
      String.raw`\ud83d\udd25\n`,
      '&#128293;&amp;',
      '%F0%9F%94%A5%2F',
      '🔥',
      '%e4%41 ',
    ])
      expect(hide(`"${before}Zq7made9upX${before}"`)).toBe(
        `"${before}[secret in .env, line 1]${before}"`,
      );
  });

  it('but not fewer than four signs', () => {
    const hide = from('PIN=471\nNAME=Kim\nTHREE=a!b');
    for (const line of ['the pin 471', 'Kim', "'a!b'"]) expect(hide(line)).toBe(line);
  });
});

describe('leaves everything readable that the last commit has too', () => {
  const commit = [
    `DATABASE_URL=${at('postgres://postgres', 'test', 'localhost/test')}\nDB_PASSWORD=root\n`,
    'src/login.test.ts',
    '# Passwords: generate one with openssl, and never use this password\n',
    String.raw`const text = "first\nShopfront\u0021";`,
  ];
  const text = `DATABASE_URL=${at('postgres://postgres', 'test', 'localhost/shop_test')}
DB_PASSWORD=root
SESSION=pass word
SIGN=Shopfront!`;
  const hide = from(text, commit);

  it.each([
    'FAIL src/login.test.ts > the latest test of postgres',
    'FAIL src/password.test.ts > the password, and Passwords with openssl',
    'AssertionError: expected "test" to be "root"',
    at('postgres://postgres', 'test', 'localhost/test'),
    "{ user: 'postgres', password: 'root' }",
    'see Shopfront!',
  ])('%s', (line) => {
    expect(hide(line)).toBe(line);
  });

  it.each([
    ['the database "shop_test"', 'the database "[secret in .env, line 1]"'],
    ['no pass', 'no [secret in .env, line 3]'],
    // A longer word that nobody can read in the commit says what stands in it.
    ['mypass', 'my[secret in .env, line 3]'],
  ])('but not %s', (line, clean) => {
    expect(hide(line)).toBe(clean);
  });
});

it('hides each line of a private key', () => {
  // Made up, with everything that only some keys have: signs at the ends of a line, and lines that look like words.
  const lines = [
    ...['+bQk7/xYw2', '//Pm4tRs9Lk+', 'qDUBPlfgIodRrcggooqllish', '/dK+h/RoNaBY/OebQqfrrg/+'],
    ...['aaaabbbbccccddddeeee', 'cp0/G+h/RoNaBY/OebQqfg==', 'Q1=='],
  ];
  const key = privateKeyOf(lines);
  const account = { type: 'service_account', private_key: key };
  const json = JSON.stringify(account);
  const files = [
    ...[key, key.replaceAll('\n', '\r\n'), json, JSON.stringify({ google: json })],
    `SIGNING="${key.replaceAll('\n', String.raw`\n`)}"`,
    `google:\n  signing: |\n${key.replaceAll(/^(?=.)/gm, '  ')}  other: x\n`,
  ];
  for (const text of files) {
    const hide = from(text);
    for (const all of [key, json, JSON.stringify({ json }), inspect(account)]) {
      const clean = all.split('\n').map(hide).join('\n');
      for (const line of lines) expect(clean).not.toContain(line);
    }
    for (const line of lines)
      // What is before and behind it can stand there too, such as the break of a line in JSON.
      expect(hide(String.raw`{"a":"x\n${line}\ny"}`)).toMatch(
        /^\{"a":"x(?:\\n)?\[secret in \.env, line \d+\](?:\\?n)?y"\}$/,
      );
  }
});

it('hides a password that a program sends as a header', () => {
  const sent = (text: string) => Buffer.from(text).toString('base64');
  const hide = from('DB_PASSWORD=test', ['DB_PASSWORD=test']);
  for (const code of [sent('me:test'), sent('me@example.com:made-up-1'), sent('kim:größe')])
    expect(hide(`  authorization: 'Basic ${code}',`)).toBe("  authorization: 'Basic [secret]',");
  for (const line of ['Basic authentication failed', 'Basic test passed', 'BASIC = 1'])
    expect(hide(line)).toBe(line);
});

describe('always hides what the person has named under "secrets"', () => {
  const values = [
    { name: 'CUSTOMER', value: 'Pineapple' },
    { name: 'PIN', value: '471' },
    { name: 'OWNER', value: 'The Shop' },
    { name: 'ADDRESS', value: 'Kim\nBerlin\n}' },
    { name: 'SIGNS', value: '§$' },
    { name: 'OTHER', value: '計画' },
  ];
  const all = values.map(({ name, value }) => `${name}="${value}"`).join('\n');
  // Also a word of the commit, and one that is too short for the rule.
  const named = values.flatMap(({ name, value }) => valueOf(name, value));
  const hide = from(all, [all, 'src/Pineapples/471.ts'], named);

  it.each([
    ['CUSTOMER=Pineapple', 'CUSTOMER=[secret CUSTOMER]'],
    ['src/Pineapples/471.ts', 'src/[secret CUSTOMER]s/[secret PIN].ts'],
    ['{"a":"The Shop","b":4711}', '{"a":"[secret OWNER]","b":[secret PIN]1}'],
    ['from The%20Shop', 'from [secret OWNER]'],
    ['from Kim', 'from [secret ADDRESS]'],
    [String.raw`"Kim\nBerlin\n}"`, '"[secret ADDRESS]"'],
    ['a § or §$.', 'a § or [secret SIGNS].'],
    // Not every sign that an older encoding would lose.
    ['✓ 計画 – done', '✓ [secret OTHER] – done'],
    // That one is no value, because every program prints it.
    ['{ a: {} }', '{ a: {} }'],
    ['The test of a shop', 'The test of a shop'],
  ])('%s', (line, clean) => {
    expect(hide(line)).toBe(clean);
  });
});

it('needs little memory for a large file, whatever signs are in it', async () => {
  // Every way of writing, and all of them in each other. Once, each of them was kept, and Node ended without a word.
  const script = `import { hiding } from ${JSON.stringify(pathToFileURL(join(root, 'dist/build-plan/hide.js')).href)};
const line = (i) => JSON.stringify({
  ...{ text: 'Grüße aus der Küche ' + i * 7919 + '\\nsagt "Kim ' + i + '"', html: '<p>Käse &amp;amp; Brot ' + i * 31 + '</p>' },
  ...{ url: 'https://example.com/a%20b/' + i + '?q=x%2Fy', json: JSON.stringify({ a: 'C:\\\\ü\\\\' + i }) },
});
for (const end of ['\\n', ',']) {
  let text = '';
  for (let i = 0; text.length < 250 * 1024; i++) text += line(i) + end;
  const hide = hiding([{ from: 'x', text, isFile: true }], [], ['the']);
  console.log(hide('the ' + line(7)));
}`;
  const args = ['--max-old-space-size=128', '--input-type=module', '--eval', script];
  const { code, out, err } = await run(process.execPath, args, { cwd: root });
  expect({ code, err }).toEqual({ code: 0, err: '' });
  expect(out).toBe('the [secret in x, line 8]\nthe [secret in x, line 1]\n');
});

it('looks at each place once, also in a large file and in a long line without any sense', () => {
  for (const piece of [
    'a',
    'pass',
    '://',
    'a:@',
    '"',
    ' ',
    '\\',
    '%25',
    'a b ',
    '{"key": "ab-12"},',
  ]) {
    const text = piece.repeat(20_000 / piece.length);
    const hide = from(text, [text.slice(0, 99)]);
    expect(hide(`x${text}y`).length).toBeGreaterThan(0);
  }
  // Every key is another one, and a check prints much.
  const keys = Array.from({ length: 3000 }, (_, i) => `"k${i}": "aB3${i}xYz${i * 7}"`);
  for (const join of [', ', ',\n']) {
    const hide = from(`{${keys.join(join)}}`, ['src/meals/list.test.ts sorts the meals (3 ms)']);
    for (let i = 0; i < 2000; i++) hide(`✓ src/meals/list.test.ts > sorts the meals ${i} (3 ms)`);
    const number = join === ', ' ? 1 : 3000;
    expect(hide(keys[2999] ?? '')).toBe(`[secret in .env, line ${number}]`);
  }
});
