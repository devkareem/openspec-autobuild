// Made-up keys, folders and addresses are put together from pieces. So no file looks as if it holds a
// real one, and the search does not stop at its own tests.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, newFolder, put } from '../../test/helpers.js';
import { hide, look } from './forms.ts';
import { lookInFile, readNames } from './private-things.ts';

const dashes = '-'.repeat(5);
const whats = (text: string) => look(text, []).map(({ what }) => what);

/** The same signs in every run, so that a failure can be repeated. They look like those of a key. */
function made(
  seed: number,
  length: number,
  signs = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
): string {
  let state = seed * 7919 + 1;
  return Array.from({ length }, () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return signs[Math.floor((state / 2 ** 32) * signs.length)];
  }).join('');
}
const HEX = '0123456789abcdef';

describe('keys are found', () => {
  // The forms that their makers use. Twenty made-up keys for each.
  it.each<[string, (seed: number) => string]>([
    ['Anthropic', (n) => ['sk', 'ant', 'api03', made(n, 93)].join('-')],
    ['OpenAI', (n) => ['sk', 'proj', made(n, 48)].join('-')],
    ['OpenAI, older', (n) => ['sk', made(n, 48)].join('-')],
    ['xAI', (n) => ['xai', made(n, 80)].join('-')],
    ['Groq', (n) => ['gsk', made(n, 52)].join('_')],
    ['Hugging Face', (n) => ['hf', made(n, 34)].join('_')],
    ['GitHub', (n) => ['ghp', made(n, 36)].join('_')],
    ['GitHub, fine', (n) => ['github', 'pat', made(n, 22), made(n + 99, 59)].join('_')],
    ['GitLab', (n) => ['glpat', made(n, 20)].join('-')],
    ['npm', (n) => ['npm', made(n, 36)].join('_')],
    ['PyPI', (n) => ['pypi', `AgE${made(n, 100)}`].join('-')],
    ['Docker Hub', (n) => ['dckr', 'pat', made(n, 27)].join('_')],
    ['Amazon', (n) => `AKIA${made(n, 16, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567')}`],
    ['Amazon, the secret', (n) => `aws_secret_access_key = ${made(n, 20)}/${made(n + 99, 19)}`],
    ['Azure storage', (n) => `AccountKey=${made(n, 43)}+${made(n + 99, 42)}==`],
    ['Google', (n) => `AIza${made(n, 35)}`],
    ['Google sign-in', (n) => ['GOCSPX', made(n, 28)].join('-')],
    ['Slack', (n) => ['xoxb', '1234567890', made(n, 24)].join('-')],
    [
      'Slack, an app',
      (n) => ['xapp', '1', 'A0123456789', '1234567890', made(n, 64, HEX)].join('-'),
    ],
    [
      'Slack, an address',
      (n) =>
        ['https://hooks.slack.com', 'services', 'T0123456789', 'B0123456789', made(n, 24)].join(
          '/',
        ),
    ],
    ['Stripe', (n) => ['sk', 'live', made(n, 24)].join('_')],
    ['SendGrid', (n) => ['SG', made(n, 22), made(n + 99, 43)].join('.')],
    ['DigitalOcean', (n) => ['dop', 'v1', made(n, 64, HEX)].join('_')],
    ['Shopify', (n) => ['shpat', made(n, 32, HEX)].join('_')],
    ['Linear', (n) => ['lin', 'api', made(n, 40)].join('_')],
    ['Notion', (n) => ['ntn', made(n, 46)].join('_')],
    ['Telegram', (n) => `123456789:AA${made(n, 33)}`],
    ['a maker that nobody has heard of', (n) => ['qqz', made(n, 40)].join('_')],
    ['a sign-in token', (n) => ['eyJhbGciOiJIUzI1', 'eyJzdWIiOiIxMjM0', made(n, 43)].join('.')],
    ['a password with a name', (n) => `"password": "${made(n, 24)}"`],
    [
      'a password in an address',
      (n) => ['postgres://admin', `${made(n, 9)}@db:5432/shop`].join(':'),
    ],
    ['a private key', () => `${dashes}BEGIN OPENSSH PRIVATE KEY${dashes}`],
  ])('of %s', (_, key) => {
    for (let seed = 1; seed <= 20; seed++) {
      const text = key(seed);
      for (const around of [text, `x\n  ${text}\n`, `<${text}>`]) {
        expect(whats(around), around).toEqual([
          expect.stringMatching(/^a (?:key|password|private key)/),
        ]);
        // Others can read the log on GitHub, so it holds only the start.
        expect(whats(around).join()).not.toContain(text.slice(0, 10));
      }
    }
  });

  it('and nothing that only looks a little like one', () => {
    for (const text of [
      made(1, 40, HEX),
      `actions/checkout@${made(2, 40, HEX)}`,
      `sha512-${made(3, 43)}+${made(4, 42)}==`,
      `sha256:${made(5, 64, HEX)}`,
      '123e4567-e89b-12d3-a456-426614174000',
      `node_modules/.pnpm/vitest@5.1.2_@types+node@22_${made(6, 32, HEX)}/node_modules`,
      'convertWorkflowTemplateToExpressionsAndBackAgain2',
      'required_approving_review_count_for_all_2026_branches',
      'openspec/changes/archive/2026-01-05-add-start/specs/start/spec.md',
      'Windows2025-VS2026-Readme and macos-26-arm64-Readme.md',
      'class="sk-fading-circle-container sk-circle-12"',
      'password: process.env.DATABASE_PASSWORD_2 ?? readPasswordFromFile',
      'https://docs.github.com/en/rest/actions/permissions#get-default-workflow-permissions-for-a-repository-2',
    ])
      expect(whats(text), text).toEqual([]);
  });
});

describe('mail addresses are found', () => {
  const at = (name: string, place: string) => [name, place].join('@');

  it.each([
    at('maria', 'blue-heron.com'),
    at('maria.lopez+news', 'mail.blue-heron.co.uk'),
    at('MARIA', 'BLUE-HERON.COM'),
    at('jörg', 'müller.de'),
    ['maria', 'blue-heron.com'].join('%40'),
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
    of('/', '', 'data', 'disk2', 'home', 'maria', 'x'),
    of('/', 'file=@', 'home', 'maria', 'x'),
    of('/', '--config=', 'home', 'maria', 'x'),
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
    of('/', 'https:', '', 'example.com', 'a', 'Users', 'maria'),
    of('/', '', 'app', 'home', 'page.tsx'),
    of('\\', 'src', 'Users', 'list'),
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
  const names = list(
    '# customers\n\n  Blue Heron  \r\nCafé Größe\nRedKite2000\nTim\nC++\n田中太郎\n山田\n김민수\n王小明\nสมชาย\nМаша\n',
  );

  // One rule: the letters and numbers of the name, in any case and with any other signs between its
  // words. It counts everywhere, also inside of longer words. No script and no length is special.
  it.each([
    [3, 'for blue heron'],
    [3, 'src/BlueHeron/x.ts'],
    [3, 'blue-heron.example.com'],
    [3, 'BLUE_HERON_KEY'],
    [3, 'Blue\n   Heron'],
    [3, '// Blue\n// Heron'],
    [3, 'Blue%20Heron'],
    [3, 'Blue.Heron.Shop'],
    [3, 'com/blue/heron/shop'],
    [3, 'com.blue.heron'],
    [3, 'myblueheronapp'],
    [3, 'Ｂｌｕｅ　Ｈｅｒｏｎ'],
    [4, 'CAFÉ GRÖßE'],
    [4, 'cafe\u0301 gro\u0308ße'],
    [5, 'Red Kite 2000'],
    [5, 'red-kite-2000'],
    [6, 'It is time'],
    [7, 'written in c++'],
    [8, '田中太郎様のために作りました'],
    [9, '山田さんへ'],
    [10, '김민수에게'],
    [11, '给王小明的报告'],
    [12, 'ถึงสมชายครับ'],
    [13, 'для Маши и машары'.replace('Маши', 'Маша')],
  ])('line %i in %j', (line, text) => {
    const found = new Set(look(text, names).map(({ what }) => what));
    expect([...found]).toEqual([`the name in line ${line} of your list`]);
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

  it('and nothing else', () => {
    expect(names).toHaveLength(11);
    expect(look('blue sky, a heron, red kites of 1999, C and a C#', names)).toEqual([]);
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
    'token=',
    'aB3_',
    '/home',
    '[0;',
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
