import { symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { commitAll, newFolder, put } from '../../test/helpers.js';
import { filesOfCommit } from '../safe-workspace/index.js';
import { readPlan } from './file.js';
import { hiding } from './hide.js';
import { givenTo, placesOf, textsOfCommit } from './values.js';

// In parts, because the search before a push takes each of them for a real password.
const WORD = 'made-up-word';
const KEY = 'Zq7made9upX';
const at = (start: string, end: string, word = WORD) => [start, `${word}@${end}`].join(':');
/** All in one file. */
const inEnv = (values: Record<string, string>) =>
  Object.entries(values).map(([name, value]) => ({ name, value, from: '.env', isNamed: false }));

describe('says where a value leads, and nothing else of it', () => {
  it.each([
    [
      at('postgres://me', 'db.example.com:5432/shop?sslmode=on'),
      'postgres://db.example.com:5432/shop',
    ],
    ['mysql://localhost/shop', 'mysql://localhost/shop'],
    [
      `sqlserver://db.example.com;database=shop;user=sa;password=${WORD}`,
      'sqlserver://db.example.com',
    ],
    [
      at('mongodb://me', 'db1.example.com:27017,db2.example.com:27017/shop'),
      'mongodb://db1.example.com:27017',
    ],
    [`https://live.example.com/${WORD}`, 'https://live.example.com'],
    [`file:./shop.db?key=${WORD}`, 'file:./shop.db'],
    [`file:///C:/data/shop.db#${WORD}`, 'file:///C:/data/shop.db'],
    [import.meta.filename, import.meta.filename],
  ])('%s', (value, place) => {
    expect(placesOf('The one that X_URL names.', inEnv({ X_URL: value }))).toBe(
      ` X_URL in .env leads to ${place}.`,
    );
  });

  it.each([
    // A "/" or a second "@" can belong to the password.
    at('postgres://me', 'localhost/shop', '123/made-up'),
    at('postgres://me', 'localhost/shop', 'made@up'),
    at('postgres://me', 'localhost/shop?mail=a@b'),
    `Server=localhost;Database=shop;Password=${WORD}`,
    '/made-up/word',
    WORD,
    `postgres://${WORD} `,
  ])('or that it cannot be shown: %s', (value) => {
    expect(placesOf('The one that X_URL names.', inEnv({ X_URL: value }))).toBe(
      ' X_URL in .env is not shown, because it could hold a secret.',
    );
  });

  it('also when the address is in several variables, and only of those that the text names', () => {
    const values = inEnv({
      ...{ DB_HOST: '127.0.0.1', PGHOST: 'localhost', DB_DATABASE: 'shop', DB_PASS: WORD },
      ...{ DB_PORT: '5433', SUPPORT: WORD },
    });
    expect(placesOf('DB_PORT and SUPPORT', values)).toBe(
      ' DB_PORT in .env leads to 5433. SUPPORT in .env is not shown, because it could hold a secret.',
    );
    expect(placesOf('The database DB_DATABASE on DB_HOST or PGHOST.', values)).toBe(
      ' DB_HOST in .env leads to 127.0.0.1. PGHOST in .env leads to localhost. DB_DATABASE in .env leads to shop.',
    );
    expect(placesOf('The one that DATABASE names.', values)).toBe('');
  });
});

it('shows nothing of a variable that the person has named under "secrets"', () => {
  const values = inEnv({ DB_HOST: 'localhost' }).map((one) => ({ ...one, isNamed: true }));
  expect(placesOf('The one on DB_HOST.', values)).toBe(
    ' DB_HOST in .env is not shown, because you have named it under "secrets".',
  );
});

it('names every place that a variable leads to, because each tool reads the files in its own order', () => {
  const project = newFolder();
  put(join(project, '.env'), 'DATABASE_URL=postgres://live.example.com/shop\n');
  put(join(project, '.env.local'), 'DATABASE_URL=postgres://localhost/shop\n');
  process.env.DATABASE_URL = 'postgres://test.example.com/shop';
  for (const files of ['[.env, .env.local]', '[.env.local, .env]']) {
    const head = 'version: 1\nbuilder: Codex\n';
    const plan = readPlan(`${head}files: ${files}\nvalues: [DATABASE_URL]\n`);
    const said = placesOf('What DATABASE_URL names.', givenTo(project, plan).values);
    expect(said).toContain(
      ' DATABASE_URL in this terminal leads to postgres://test.example.com/shop.',
    );
    expect(said).toContain(' DATABASE_URL in .env leads to postgres://live.example.com/shop.');
    expect(said).toContain(' DATABASE_URL in .env.local leads to postgres://localhost/shop.');
    expect(said).toMatch(/ Nobody knows here which of them the command reads\.$/);
  }
  delete process.env.DATABASE_URL;
});

const HEAD = 'version: 1\nbuilder: Codex\n';

describe('gives all that the plan passes on to the one who hides it', () => {
  it('from files of any kind, and from variables', () => {
    const project = newFolder();
    const files = {
      '.npmrc': `//registry.example.com/:_authToken=${KEY}\n`,
      '.env': `CUSTOMER=Pineapple\nDATABASE_URL=${at('postgres://me', 'localhost/shop')}\n`,
      'secrets/db_password.txt': 'Plum!25',
      'wide.local': Buffer.from('\ufeffthing: Xy7made9upZ\r\n', 'utf16le'),
      // As older programs on Windows and for Java write it.
      'old.properties': Buffer.from('thing=größe7straße', 'latin1'),
    };
    for (const [name, text] of Object.entries(files)) put(join(project, name), text);
    process.env.SHOP_OWNER = 'Somebody';
    process.env.SHOP_OTHER = 'Nobody knows';
    const names = `files: [${Object.keys(files).join(', ')}, gone.txt]\nvalues: [SHOP_OTHER]\n`;
    const plan = readPlan(`${HEAD}${names}secrets: [Customer, SHOP_OWNER]\n`);
    const { passed, named, notRead } = givenTo(project, plan);
    delete process.env.SHOP_OWNER;
    delete process.env.SHOP_OTHER;
    expect(notRead).toEqual([]);
    const hide = hiding(passed, named, ['Pineapple, Somebody and Nobody']);
    const secrets = [KEY, 'Pineapple', WORD, 'Plum!25', 'Xy7made9upZ', 'größe7straße'];
    expect([...secrets, 'Somebody', 'Nobody knows'].map(hide)).toEqual([
      '[secret in .npmrc, line 1]',
      // As it stands in the plan.
      '[secret Customer]',
      '[secret in .env, line 2]',
      '[secret in secrets/db_password.txt, line 1]',
      '[secret in wide.local, line 1]',
      '[secret in old.properties, line 1]',
      '[secret SHOP_OWNER]',
      '[secret SHOP_OTHER]',
    ]);
  });

  it('and says into which files nobody looks', () => {
    const project = newFolder();
    put(join(project, 'shop.sqlite'), Buffer.from('SQLite format 3\0shop'));
    put(join(project, 'large.sql'), 'x'.repeat(256 * 1024 + 1));
    put(join(project, 'just.sql'), 'x'.repeat(256 * 1024));
    put(join(project, 'empty.txt'), '');
    const plan = readPlan(`${HEAD}files: [shop.sqlite, large.sql, just.sql, empty.txt]\n`);
    expect(givenTo(project, plan).notRead).toEqual(['shop.sqlite', 'large.sql']);
  });

  it('and not into more than one megabyte of all, as they stand in the plan', () => {
    const project = newFolder();
    const names = [1, 2, 3, 4, 5].map((number) => `${number}.sql`);
    for (const name of names) put(join(project, name), 'x'.repeat(250 * 1024));
    put(join(project, '.env'), 'A=1');
    const plan = readPlan(`${HEAD}files: [${[...names, '.env'].join(', ')}]\n`);
    const { notRead, passed } = givenTo(project, plan);
    expect(notRead).toEqual(['5.sql']);
    expect(passed.map(({ from }) => from)).toEqual([...names.slice(0, 4), '.env']);
  });
});

it('reads what the last commit has, and not what is behind a link or beside it', async () => {
  const project = newFolder();
  const files = {
    '.gitignore': '.env\n',
    '.env': KEY,
    'src/shop.ts': 'the shop\n',
    'large.txt': 'x'.repeat(1024 * 1024 + 1),
    'picture.bin': 'a\0b',
  };
  for (const [name, text] of Object.entries(files)) put(join(project, name), text);
  // Not everybody may make one on Windows. Git writes a file with the name in its place there.
  if (process.platform !== 'win32') symlinkSync('../.env', join(project, 'src/link.ts'));
  commitAll(project);
  put(join(project, 'new.txt'), 'not committed');
  const links = process.platform === 'win32' ? [] : ['src/link.ts'];
  expect([...textsOfCommit(project, await filesOfCommit(project))]).toEqual([
    ...['.gitignore', '.env\n', 'large.txt', 'picture.bin', ...links, 'src/shop.ts', 'the shop\n'],
  ]);
});

describe('finds what the person has named under "secrets" in files of any form', () => {
  const given = (name: string, text: string) => {
    const project = newFolder();
    put(join(project, name), text);
    const plan = readPlan(`${HEAD}files: [${name}]\nsecrets: [PIN, TOKEN, TYPO]\n`);
    return givenTo(project, plan);
  };

  it.each([
    ['.dev.vars', 'PIN=0123\nTOKEN="test" # old\n'],
    ['settings.toml', '[shop]\nPIN = 0123\ntoken = "test"\n'],
    ['secrets.json', '{"shop":{"pin":"0123","token":["test"]},"port":1}'],
    ['comments.json', '{\n  // The one for tests\n  "TOKEN": "test", "PIN": "0123",\n}\n'],
    [
      'settings.yaml',
      'a: 1\n---\nshop: {pin: 0123, port: 1}\nToken:\n  first: test # old\n  other: ~\n',
    ],
    ['anchors.yml', 'PIN: &a 0123\nx: *a\nTOKEN: |\n  test\n'],
  ])('%s', (name, text) => {
    const { passed, named, notFound } = given(name, text);
    expect(notFound).toEqual(['TYPO']);
    // The commit has both words, and one is short.
    const hide = hiding(passed, named, ['test 0123']);
    expect(hide('signed in with pin 0123 as test')).toMatch(
      /^signed in with pin \[secret pin\] as \[secret token\]$/i,
    );
    expect(hide('null and ~')).toBe('null and ~');
  });

  it.each([
    ['s.ini', 'PIN=123 ; the old one\nTOKEN=test ; x\n'],
    ['.envrc', 'export PIN=123; export TOKEN=test\n'],
    ['shop.conf', 'PIN = 123;\nTOKEN="test", x\n'],
    ['twice.env', 'PIN=417 # old\n#TOKEN=417x\nPIN=123\nTOKEN=test\n'],
    ['properties.ini', 'PIN = 123 ; the old one\nTOKEN=test ; x\n'],
    ['shop.php', "<?php return ['PIN' => '123', 'token' => \"test\"];\n"],
    [
      'json.env',
      String.raw`A={"PIN":"123","b":1} # x` + '\n' + String.raw`B="{\"TOKEN\": \"test\"}"`,
    ],
  ])('whatever stands behind it: %s', (name, text) => {
    const { passed, named, notFound, unclear } = given(name, text);
    expect([notFound, unclear]).toEqual([['TYPO'], []]);
    const hide = hiding(passed, named, ['signed in with pin 123 as test; the old one']);
    expect(hide('signed in with pin 123 as test')).toBe(
      'signed in with pin [secret PIN] as [secret TOKEN]',
    );
    // The note behind it is no secret.
    expect(hide('the old one')).toBe('the old one');
  });

  it('also when it has a sign that can stand behind a value', () => {
    const { passed, named } = given('a.env', 'PIN=12;34#5 six\nTOKEN="a b" # x\n');
    const hide = hiding(passed, named, ['12 34 5 six a b x']);
    expect(hide('12;34#5 six, 12;34, 12, 34 and a b or a')).toBe(
      '[secret PIN], [secret PIN], [secret PIN], 34 and [secret TOKEN] or a',
    );
  });

  it('or says where nobody can tell the value, also when it is known from another file', () => {
    const project = newFolder();
    put(join(project, '.env'), 'PIN=417\nMY_TOKEN=1\n');
    put(join(project, 'web.config'), '<a>größe</a>\n<add key="PIN" value="123"/>\n');
    put(join(project, '.netrc'), 'machine example.com login me token test\n');
    const plan = readPlan(`${HEAD}files: [.env, web.config, .netrc]\nsecrets: [PIN, TOKEN]\n`);
    const { unclear, notFound } = givenTo(project, plan);
    expect(unclear).toEqual([
      { name: 'PIN', from: 'web.config', line: 2 },
      { name: 'TOKEN', from: '.netrc', line: 1 },
    ]);
    // So each name is in one list only.
    expect(notFound).toEqual([]);
  });

  it('and says for which names nothing was found', () => {
    expect(given('login.xml', '<pin>0123</pin>').notFound).toEqual(['TOKEN', 'TYPO']);
    expect(given('deep.json', '['.repeat(50_000) + 'PIN').unclear).toHaveLength(1);
    // One that is there and has no value is no secret either.
    process.env.TYPO = '';
    expect(given('a.env', 'PIN=\n').notFound).toEqual(['PIN', 'TOKEN', 'TYPO']);
    delete process.env.TYPO;
  });
});

it('hides what the person has named, also in the value of another variable', () => {
  const project = newFolder();
  put(
    join(project, '.env'),
    'CUSTOMER=pineapple\nDB_NAME=pineapple\nDATABASE_URL=postgres://localhost:5433/pineapple\n',
  );
  const plan = readPlan(`${HEAD}files: [.env]\nsecrets: [CUSTOMER]\n`);
  const { hide, values } = givenTo(project, plan);
  expect(hide(placesOf('The pineapple in DATABASE_URL, DB_NAME and CUSTOMER', values))).toBe(
    ' CUSTOMER in .env is not shown, because you have named it under "secrets". DATABASE_URL in .env leads to postgres://localhost:5433/[secret CUSTOMER]. DB_NAME in .env leads to [secret CUSTOMER].',
  );
});

it('has another print as soon as anything of it is different', () => {
  const project = newFolder();
  const plan = readPlan(
    'version: 1\nbuilder: Codex\nfiles: [a.local]\nvalues: [SHOP_TEST_VALUE]\n',
  );
  const print = () => givenTo(project, plan).print;
  const prints = [print()];
  put(join(project, 'a.local'), 'Server=one');
  prints.push(print());
  put(join(project, 'a.local'), 'Server=two');
  prints.push(print());
  process.env.SHOP_TEST_VALUE = 'https://live.example.com';
  prints.push(print());
  expect(new Set(prints).size).toBe(4);
  expect(print()).toBe(prints[3]);
  delete process.env.SHOP_TEST_VALUE;
  expect(print()).toBe(prints[2]);
});
