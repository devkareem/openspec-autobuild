import { describe, expect, it } from 'vitest';
import { random } from '../../test/random.js';
import { Secrets, wordsOf } from './secrets.js';

const PLACE = '[secret KEY]';

describe('A secret is replaced', () => {
  it.each([
    ['an ordinary one', 'a1b2c3d4'],
    ['with signs of patterns', 'a.b*c+(d)[e]{f}|^$\\-/'],
    ['with quotes and a line break', 'say "hi"\\n and\n\tbye'],
    ['with letters of other scripts', 'schlüssel-計画-🔑'],
    ['a short one', 'x9'],
    ['with spaces around it', '  a1b2c3d4  '],
  ])('in every common spelling: %s', (_, secret) => {
    const secrets = new Secrets({ KEY: secret });
    const json = JSON.stringify({ text: `before ${secret} after` });
    for (const text of [
      `before ${secret} after`,
      `${secret}${secret}`,
      json,
      JSON.stringify({ inner: json }),
      `https://example.com/?key=${encodeURIComponent(secret)}&x=1`,
    ]) {
      const clean = secrets.clean(text);
      expect(clean).toContain(PLACE);
      expect(secrets.clean(clean)).toBe(clean);
      for (const form of [secret.trim(), JSON.stringify(secret.trim()).slice(1, -1)])
        expect(clean.replaceAll(PLACE, '')).not.toContain(form);
    }
    const line = secrets.cleanLine(json);
    expect((JSON.parse(line) as { text: string }).text).toContain(PLACE);
  });

  it.each([
    [
      'PHP, which escapes slashes',
      'abcd/efgh+ijkl/mnop',
      String.raw`{"key":"abcd\/efgh+ijkl\/mnop"}`,
    ],
    [
      'Python, which escapes letters',
      'schlüssel-計🔑',
      String.raw`"schl\u00fcssel-\u8a08\ud83d\udd11"`,
    ],
    ['Go, which escapes signs of HTML', 'a<b>&c', String.raw`"a\u003cb\u003E\u0026c"`],
    ['a page in HTML', `a&"b'c/d`, 'a&amp;&quot;b&#39;c&#x2F;d'],
    ['a form', 'a b+c', 'x=a+b%2Bc&y'],
    ['Bash in quotes', "it's-a-bc", String.raw`export KEY='it'\''s-a-bc'`],
    ['Bash in two kinds of quotes', "it's-a-bc", `KEY='it'"'"'s-a-bc'`],
    ['PowerShell and SQL', "it's-a-bc", "$key = 'it''s-a-bc'"],
    ['a table', 'a"b"c', 'x;"a""b""c";y'],
    ['JSON in a link', 'a"b/c', 'x=%7B%22k%22%3A%22a%5C%22b%2Fc%22%7D'],
  ])('as others write it: %s', (_, secret, text) => {
    const clean = new Secrets({ KEY: secret }).clean(text);
    expect(clean).toContain(PLACE);
    expect(clean.replace(PLACE, '')).not.toMatch(/mnop|schl|[bc]/);
  });

  it('however ways to write it are put into each other', () => {
    const escaped = (sign: string) =>
      Array.from(
        { length: sign.length },
        (_, i) => String.raw`\u` + sign.charCodeAt(i).toString(16).padStart(4, '0'),
      ).join('');
    const json = (text: string) => JSON.stringify(text).slice(1, -1);
    const ways: Record<string, (text: string) => string> = {
      json,
      bash: (text) => text.replaceAll("'", String.raw`'\''`),
      quotes: (text) => text.replaceAll("'", `'"'"'`),
      sql: (text) => text.replaceAll("'", "''"),
      table: (text) => text.replaceAll('"', '""'),
      php: (text) => json(text).replaceAll('/', String.raw`\/`),
      python: (text) => json(text).replace(/[^\0-\x7f]/gu, escaped),
      go: (text) => json(text).replace(/[<>&]/g, escaped),
      link: (text) => encodeURIComponent(text),
      form: (text) => new URLSearchParams({ x: text }).toString().slice(2),
    };
    const signs = [
      'a',
      'Z',
      '7',
      'é',
      '計',
      '🔑',
      '\n',
      '\t',
      '\\',
      ...Array.from('/+=-_.$&<>"\' %#?^|(){}[]*'),
    ];
    const isLink = (name: string) => name === 'link' || name === 'form';
    let tried = 0;
    for (let seed = 1; seed <= 4000; seed++) {
      const { pick, whole } = random(seed);
      const secret = Array.from({ length: 6 + whole(14) }, () => pick(signs)).join('');
      if (secret.trim() !== secret) continue;
      const shells = ['bash', 'quotes', 'sql', 'table'];
      const names = Array.from({ length: 1 + whole(3) }, () => pick(Object.keys(ways)));
      // At most one link, and around everything else, because nobody writes it in another way.
      // At most one kind of quotes too, and inside of everything else.
      const chosen = [
        ...names.filter((name) => shells.includes(name)).slice(0, 1),
        ...names.filter((name) => !isLink(name) && !shells.includes(name)),
        ...names.filter(isLink).slice(0, 1),
      ];
      const text = chosen.reduce((so, name) => ways[name]?.(so) ?? so, `before${secret}after`);
      const clean = new Secrets({ KEY: secret }).clean(text);
      if (clean !== `before${PLACE}after`)
        throw new Error(
          `seed ${seed}: ${JSON.stringify(secret)} by ${chosen.join(', then ')} became ${clean}`,
        );
      tried++;
    }
    expect(tried).toBeGreaterThan(3000);
  });

  it.each([
    ['UTF-8', (text: string) => Buffer.from(text)],
    [
      'UTF-16, as Windows PowerShell writes it',
      (text: string) => Buffer.from(`\ufeff${text}`, 'utf16le'),
    ],
    [
      'UTF-16 with the other order',
      (text: string) => Buffer.from(`\ufeff${text}`, 'utf16le').swap16(),
    ],
    ['an old encoding of Windows', (text: string) => Buffer.from(text, 'latin1')],
  ])('in the bytes of a file, and nothing else changes: %s', (_, bytes) => {
    const secrets = new Secrets({ KEY: 'made-üp-key/1' });
    const text = 'é before\r\nmade-üp-key/1\r\nafter ü';
    expect(secrets.cleanBytes(bytes(text))).toEqual(bytes(text.replace('made-üp-key/1', PLACE)));
    expect(secrets.cleanBytes(bytes('nothing here é'))).toEqual(bytes('nothing here é'));
    const odd = Buffer.concat([bytes(text), Buffer.from([0xff])]);
    expect(secrets.cleanBytes(odd).includes('key')).toBe(false);
    expect(secrets.cleanBytes(odd).at(-1)).toBe(0xff);
  });

  it('only once, also when it is a part of its own name or of the word around it', () => {
    const secrets = new Secrets({ KEY: 'secret', secret: 'KEY', X: 'e' });
    const clean = secrets.clean('a secret KEY here');
    expect(clean).toBe('a [secret KEY] [secret secret] h[secret X]r[secret X]');
    expect(secrets.clean(clean)).toBe(clean);
  });

  it('but the words of the program itself stay, so that it can read an answer', () => {
    const schema = {
      type: 'object',
      properties: { severity: { enum: ['must', 'could'] }, line: { type: 'integer' } },
    };
    const secrets = new Secrets({ A: 'must', B: 'severity', C: '12', D: 'postgres' });
    const answer = { severity: 'must', line: 12, text: 'It must use postgres.' };
    expect(secrets.cleanAll(answer, wordsOf(schema))).toEqual({
      ...{ severity: 'must', line: 12, text: 'It [secret A] use [secret D].' },
    });
  });

  it('in a long log without delay', () => {
    const line = 'MADEUP/bCd+EfGh'.repeat(4);
    const key = `-----BEGIN-----\n${`${line}\n`.repeat(26)}-----END-----`;
    const secrets = new Secrets({ KEY: key, PASSWORD: 'pa/ss"wo rd!' });
    const log = '{"text":"I run \\"npm test\\" in C:\\\\work and see https://example.com/a?b=c"}\n';
    const text = `${log.repeat(20_000)}${'\\'.repeat(100_000)}`;
    // A pattern that never comes to an end is ended by the limit of the test, which is not about speed.
    expect(secrets.clean(`${text}\n${key}`) === `${text}\n${PLACE}`).toBe(true);
  });

  it('also line by line, when it has several', () => {
    const lines = ['-----BEGIN MADE UP-----', 'AAAABBBBCCCCDDDD', 'EEEEFFFFGGGGHHHH', 'end'];
    const secrets = new Secrets({ KEY: lines.join('\n') });
    expect(secrets.clean(`x\n${lines.join('\r\n')}\n`)).toBe(`x\n${PLACE}\n`);
    expect(secrets.clean(lines.map((line) => `> ${line}\n`).join(''))).toBe(
      `> ${PLACE}\n> ${PLACE}\n> ${PLACE}\n> end\n`,
    );
    expect(secrets.clean('This is the end.')).toBe('This is the end.');
  });

  it('as a number, as the name of a part, and never by breaking the JSON', () => {
    const secrets = new Secrets({ KEY: '12345678', TYPE: 'result', ONE: '1' });
    const line = '{"type":"result","pin":12345678,"list":[true,null,2.5,"1"],"12345678":{}}';
    expect(JSON.parse(secrets.cleanLine(line))).toEqual({
      ...{ type: '[secret TYPE]', pin: PLACE, list: [true, null, 2.5, '[secret ONE]'] },
      [PLACE]: {},
    });
  });

  it('the longest one first, and each under its own name', () => {
    const secrets = new Secrets({ SHORT: 'abc', LONG: 'abcdef', EMPTY: '', SPACE: '  ' });
    expect(secrets.clean('abcdef abc a b')).toBe('[secret LONG] [secret SHORT] a b');
  });

  it('also a whole file in one value', () => {
    const file = 'aB3/'.repeat(50_000);
    const clean = new Secrets({ KEY: file }).clean(`before ${file} after`);
    expect(clean.replaceAll(PLACE, '')).toBe('before  after');
  });

  it('while everything else stays exactly as it was', () => {
    const line = '{ "big": 12345678901234567890, "a": 1.0, "u": "\\u00e9" }';
    expect(new Secrets({ KEY: 'other' }).cleanLine(line)).toBe(line);
    expect(new Secrets({}).cleanLine(line)).toBe(line);
    expect(new Secrets({}).clean('text')).toBe('text');
  });
});
