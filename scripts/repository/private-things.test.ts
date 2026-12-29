// Made-up keys, folders and addresses are put together from pieces. So no file looks as if it holds a
// real one, and the search does not stop at its own tests.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, newFolder, put } from '../../test/helpers.js';
import { hide, look, lookInFile, readNames } from './private-things.ts';

const dashes = '-'.repeat(5);
const letters = (length: number) => 'aB3dE5gH7jK9'.repeat(10).slice(0, length);
const whats = (text: string) => look(text, []).map(({ what }) => what);

describe('keys are found', () => {
  it.each([
    ['an AI service', ['sk', 'ant', 'api03', letters(30)].join('-')],
    ['an AI service', ['sk', 'proj', letters(40)].join('-')],
    ['GitHub', ['ghp', letters(36)].join('_')],
    ['GitHub', ['github', 'pat', letters(40)].join('_')],
    ['GitLab', ['glpat', letters(20)].join('-')],
    ['npm', ['npm', letters(36)].join('_')],
    ['Amazon', `AKIA${letters(16).toUpperCase()}`],
    ['Google', `AIza${letters(35)}`],
    ['Slack', ['xoxb', '1234567890', letters(12)].join('-')],
    ['Stripe', ['sk', 'live', letters(24)].join('_')],
    ['Hugging Face', ['hf', letters(34)].join('_')],
    ['an AI service', ['xai', letters(80)].join('-')],
    ['an AI service', ['gsk', letters(52)].join('_')],
    ['SendGrid', ['SG', letters(22), letters(43)].join('.')],
    ['DigitalOcean', ['dop', 'v1', 'a1b2'.repeat(16)].join('_')],
    ['Google', ['GOCSPX', letters(28)].join('-')],
    ['Slack', ['xapp', '1', 'A0123456789', '1234567890', letters(24)].join('-')],
    [
      'Slack',
      ['https://hooks.slack.com', 'services', 'T0123456789', 'B0123456789', letters(24)].join('/'),
    ],
    ['PyPI', ['pypi', `AgE${letters(60)}`].join('-')],
    ['Shopify', ['shpat', 'a1b2'.repeat(8)].join('_')],
  ])('of %s', (maker, key) => {
    for (const text of [key, `KEY="${key}"`, `{"key":"${key}"}`, `x\n  ${key}\n`]) {
      expect(whats(text)).toEqual([expect.stringContaining(`a key of ${maker}`)]);
      // Others can read the log on GitHub, so it holds only the start.
      expect(whats(text).join()).not.toContain(key.slice(0, 8));
    }
  });

  it.each([
    ['a private key', `${dashes}BEGIN OPENSSH PRIVATE KEY${dashes}`],
    ['a private key', `${dashes}BEGIN PRIVATE KEY${dashes}`],
    ['a sign-in token', ['eyJhbGciOiJIUzI1', 'eyJzdWIiOiIxMjM0', letters(20)].join('.')],
    ['a key of Amazon', `aws_secret_access_key = ${letters(20)}/${letters(19)}`],
    ['a key of Amazon', `"AWS_SECRET_ACCESS_KEY": "${letters(40)}"`],
    ['a password in an address', ['postgres://admin', 'hunter2@db:5432/shop'].join(':')],
  ])('as %s', (what, text) => {
    expect(whats(text)).toEqual([expect.stringContaining(what)]);
  });
});

// The titles below have only a number. A title with a made-up address would keep the output of a failed
// test from being kept, because the search would find it there.
describe('mail addresses are found', () => {
  const at = (name: string, place: string) => [name, place].join('@');

  it.each([
    at('maria', 'blue-heron.com'),
    at('maria.lopez+news', 'mail.blue-heron.co.uk'),
    at('MARIA', 'BLUE-HERON.COM'),
    at('jörg', 'müller.de'),
    // Looks like an address for examples, and is not.
    at('maria', 'myexample.com'),
    at('maria', 'example.com.blue-heron.com'),
  ])('form %#', (mail) => {
    expect(whats(`Write to <${mail}>, please.`)).toEqual([`a mail address (${mail.slice(0, 1)}…)`]);
  });

  it.each([
    'test@example.com',
    'a@mail.example.org',
    'x@computer.invalid',
    '583231+octocat@users.noreply.github.com',
    'noreply@anthropic.com',
    'git@github.com:octocat/hello.git',
    `pnpm@10.26.2 and ${at('tool', '1.2.x-beta.one')}`,
    at('icon', '2x.png'),
    '@actions/checkout@v7',
    'a @ b.com',
  ])('and number %# is nobody’s', (text) => {
    expect(whats(text)).toEqual([]);
  });
});

describe('home folders are found', () => {
  const of = (sign: string, ...parts: string[]) => parts.join(sign);

  it.each([
    of('\\', 'C:', 'Users', 'maria', 'shop'),
    of('\\\\', 'C:', 'Users', 'maria', 'shop'),
    of('/', 'c:', 'users', 'maria'),
    of('/', 'file://', 'C:', 'Users', 'maria', 'x.js:3:1'),
    of('/', '', 'Users', 'maria', 'shop'),
    of('/', '', 'home', 'maria'),
    of('/', '', 'c', 'Users', 'maria'),
    of('/', '', 'mnt', 'c', 'Users', 'maria'),
    of('\\', '\\\\wsl.localhost', 'Ubuntu', 'home', 'maria'),
    of('%5C', 'c%3A', 'Users', 'maria'),
    of('%2F', '', 'home', 'maria'),
    of('-', 'C-', 'Users', 'maria', 'shop'),
    of('/', '.claude', 'projects', of('-', '', 'home', 'maria', 'shop')),
    of('/', 'PATH=/bin:', 'home', 'maria', 'bin'),
    of('/', '', '', 'wsl.localhost', 'Ubuntu', 'home', 'maria', 'x'),
    of('/', '', '', 'wsl$', 'Ubuntu-24.04', 'home', 'maria'),
    of('/', '', 'run', 'desktop', 'mnt', 'host', 'c', 'Users', 'maria', 'x'),
    of('/', '', 'host_mnt', 'c', 'Users', 'maria'),
    of('/', '', 'mnt', 'c', 'users', 'maria'),
    of('/', '', 'var', 'home', 'maria', 'x'),
    of('/', '', 'System', 'Volumes', 'Data', 'Users', 'maria'),
    of('/', 'vscode-remote:', '', 'wsl+Ubuntu', 'home', 'maria', 'x'),
    of('/', '-v', 'home', 'maria:', 'x'),
    of('/', '-I', 'home', 'maria', 'include'),
    of('\\', '-IC:', 'Users', 'maria', 'include'),
    of('/', '\u001b[32m', 'home', 'maria'),
    of('\\', '[1;32mC:', 'Users', 'maria'),
    of('/', '.claude', 'projects', of('-', '', 'mnt', 'c', 'Users', 'maria', 'shop')),
  ])('form %#', (path) => {
    for (const text of [path, `"${path}"`, `at run (${path})`])
      expect(whats(text)).toEqual(['the home folder of a person (m…)']);
  });

  it.each([
    of('\\', 'C:', 'Users', 'runneradmin', 'AppData'),
    of('/', '', 'home', 'runner', 'work'),
    of('/', '', 'home', 'node.'),
    of('/', '', 'home', '<name>'),
    of('/', '', 'Users', '$USER'),
    of('\\', 'C:', 'Users', '%USERNAME%'),
    of('/', '', 'home', '...'),
    of('/', 'https://example.com', 'home', 'start'),
    of('/', 'GET ', 'users', 'octocat'),
    of('/', 'src', 'home', 'page.ts'),
    of('/', 'http:', '', 'users', 'octocat'),
    of('/', 'my-app', 'home', 'start'),
    '--home-color: blue',
  ])('and number %# is nobody’s', (text) => {
    expect(whats(text)).toEqual([]);
  });
});

describe('names from the list are found', () => {
  const list = (text: string | Buffer) => {
    const folder = newFolder();
    git(folder, 'init', '--quiet');
    put(join(folder, '.autobuild/private-names.txt'), '');
    writeFileSync(join(folder, '.autobuild/private-names.txt'), text);
    return readNames(folder);
  };
  const names = list('# customers\n\n  Blue Heron  \r\nCafé Größe\nc++ (old)\n---\n');

  it.each([
    [3, 'for blue heron'],
    [3, 'src/BlueHeron/x.ts'],
    [3, 'blue-heron.example.com'],
    [3, 'BLUE_HERON_KEY'],
    [3, 'Blue\n   Heron'],
    [3, 'Blue%20Heron'],
    [4, 'CAFÉ GRÖSSE'.replace('SS', 'ß')],
    [4, 'cafe\u0301 gro\u0308ße'],
    [5, 'the C++ (OLD) part'],
  ])('line %i in %j', (line, text) => {
    expect(look(text, names).map(({ what }) => what)).toEqual([
      `the name in line ${line} of your list`,
    ]);
  });

  it('and hidden in what a message repeats', () => {
    const mail = ['maria', 'heron.com'].join('@');
    expect(hide(`docs/Blue Heron/BLUE_HERON ${mail}/a.md`, names)).toBe('docs/B…/B… m…/a.md');
    expect(hide('docs/plan.md', names)).toBe('docs/plan.md');
  });

  it('from a list that Windows wrote, and never guessed', () => {
    const text = 'Café Größe\r\n';
    for (const fine of [text, `\ufeff${text}`, Buffer.from(`\ufeff${text}`, 'utf16le')])
      expect(look('Café Größe', list(fine))).toHaveLength(1);
    for (const unsure of [
      Buffer.from(text, 'latin1'),
      Buffer.from(text, 'utf16le'),
      'Caf\ufffd Gr\ufffd\ufffde\n',
    ])
      expect(() => list(unsure)).toThrow(/is not saved as UTF-8/);
  });

  it('and a short one only as a word of its own', () => {
    const short = list('Tim\nAnna\nBlue Heron\nМаша\n');
    const count = (text: string) => look(text, short).length;
    for (const word of ['It is time to optimize', 'timing', 'Savannah', 'a hosanna', 'машар'])
      expect(count(word), word).toBe(0);
    for (const word of [
      'Tim',
      'for tim.',
      'TIM_KEY',
      'tim-2',
      'TimProject',
      'forTim',
      'tim2',
      'mail/anna/x',
      'AnnaShop',
      'для Маша',
    ])
      expect(count(word), word).toBe(1);
    expect(count('blueheronapp.example.com')).toBe(1);
  });

  it('and nothing else', () => {
    expect(names).toHaveLength(3);
    expect(look('blue sky, a heron, --- and c (old)', names)).toEqual([]);
  });
});

describe('files of every kind are read', () => {
  const folder = newFolder();
  git(folder, 'init', '--quiet');
  put(join(folder, '.autobuild/private-names.txt'), 'Blue Heron\n');
  const names = readNames(folder);
  const text = 'one\ntwo\nfor Blue Heron\n';
  const what = 'the name in line 1 of your list';

  it('with the line of each finding', () => {
    expect(lookInFile(Buffer.from(`${text}${text}`), names)).toEqual({
      readable: true,
      hits: [
        { what, line: 3 },
        { what, line: 6 },
      ],
    });
  });

  it('also UTF-16, as PowerShell writes it', () => {
    const little = Buffer.from(`\ufeff${text}`, 'utf16le');
    expect(lookInFile(little, names)).toEqual({ readable: true, hits: [{ what, line: 3 }] });
    const big = Buffer.from(little).swap16();
    expect(lookInFile(big, names)).toEqual({ readable: true, hits: [{ what, line: 3 }] });
  });

  it('also with letters as older programs on Windows write them', () => {
    const list = newFolder();
    git(list, 'init', '--quiet');
    put(join(list, '.autobuild/private-names.txt'), 'Café Größe\nСиняя Цапля\n');
    const old = Buffer.from('one\nfor Café Größe\n', 'latin1');
    const accents = readNames(list);
    // Which letters these bytes mean depends on the computer, so a person has to look at the file too.
    expect(lookInFile(old, accents)).toEqual({
      readable: false,
      hits: [{ what: 'the name in line 1 of your list', line: 2 }],
    });
    // One letter in the old way does not hide the rest of the file.
    const both = Buffer.concat([Buffer.from('für Café Größe\n'), Buffer.from('Größe\n', 'latin1')]);
    expect(lookInFile(both, accents).hits).toEqual([
      { what: 'the name in line 1 of your list', line: 1 },
    ]);
    // UTF-16 without a mark, in letters that are not those of English.
    const wide = Buffer.from('для Синяя Цапля\n', 'utf16le');
    for (const content of [wide, Buffer.from(wide).swap16()])
      expect(lookInFile(content, accents).hits).toEqual([
        { what: 'the name in line 2 of your list' },
      ]);
  });

  it('also the texts inside of a picture, which nobody can search otherwise', () => {
    const mail = ['maria', 'blue-sky.com'].join('@');
    const picture = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13]),
      Buffer.from(`Author\0Blue Heron\0Mail\0${mail}\0`),
      Buffer.from('Blue Heron', 'utf16le'),
    ]);
    const { readable, hits } = lookInFile(picture, names);
    expect(readable).toBe(false);
    expect(hits).toEqual([{ what }, { what }, { what: 'a mail address (m…)' }]);
  });

  // A pattern that begins anew at each letter needs four times as long for twice the text, and hours for
  // these. So this does not look at the clock: with such a pattern it does not end.
  it.each([
    'aB3',
    'a.b-c+',
    'a@',
    'a@b.',
    'eyJ-',
    'eyJa.',
    'sk-',
    'a://b:',
    '/',
    '\\',
    '%2F',
    'xoxb',
    ' ',
  ])('and a long line of %j is no problem', (piece) => {
    expect(lookInFile(Buffer.from(piece.repeat(300_000)), names).readable).toBe(true);
  });
});
