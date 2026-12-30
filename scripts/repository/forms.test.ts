// Made-up keys, folders and addresses are put together from pieces. So no file looks as if it holds a
// real one, and the search does not stop at its own tests.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { root } from '../../test/helpers.js';
import { hide, look } from './forms.ts';
import { listed } from './testing/project.js';
import { at, HEX, LETTERS, made, NAMES, PLACES, SPELLINGS, THINGS } from './testing/spellings.js';

const dashes = '-'.repeat(5);
const whats = (text: string) => look(text, []).map(({ what }) => what);

// Not a list of examples: everything private, in every way to write it, with everything around it.
describe('everything private is found, however it is written and whatever stands around it', () => {
  const names = listed(NAMES);

  for (const [thing, text] of Object.entries(THINGS))
    it.each(Object.entries(SPELLINGS))(`${thing}, %s`, (_, write) => {
      const missed = PLACES.filter(
        (place) => !look(`one\n${at(place, write(text))}\n`, names).some(({ line }) => line === 2),
      );
      expect(missed).toEqual([]);
    });

  it('and nothing is found where nothing is', () => {
    for (const write of Object.values(SPELLINGS))
      for (const place of PLACES)
        for (const text of [
          'a plan',
          'v1.2.3',
          'src/main.ts',
          'test@example.com',
          'größer & 計画',
        ]) {
          const all = at(place, write(text));
          expect(look(all, names), all).toEqual([]);
        }
  });

  it('and no message repeats it', () => {
    for (const [thing, text] of Object.entries(THINGS))
      for (const [spelling, write] of Object.entries(SPELLINGS)) {
        const shown = hide(`docs/${write(text)}`, names);
        expect(look(shown, names), `${thing}, ${spelling}: ${shown}`).toEqual([]);
      }
  });
});

describe('keys are found', () => {
  // The forms that their makers use, and what people choose themselves. A hundred for each.
  it.each<[string, (seed: number) => string]>([
    ['Anthropic', (n) => ['sk', 'ant', 'api03', made(n, 93)].join('-')],
    ['OpenAI', (n) => ['sk', 'proj', made(n, 48)].join('-')],
    ['OpenAI, older', (n) => ['sk', made(n, 48)].join('-')],
    ['xAI', (n) => ['xai', made(n, 80)].join('-')],
    ['Groq', (n) => ['gsk', made(n, 52)].join('_')],
    ['Hugging Face', (n) => ['hf', made(n, 34)].join('_')],
    ['GitHub', (n) => ['ghp', made(n, 36)].join('_')],
    ['GitHub, fine', (n) => ['github', 'pat', made(n, 22), made(n + 999, 59)].join('_')],
    ['GitLab', (n) => ['glpat', made(n, 20)].join('-')],
    ['npm', (n) => ['npm', made(n, 36)].join('_')],
    ['PyPI', (n) => ['pypi', `AgE${made(n, 100)}`].join('-')],
    ['Docker Hub', (n) => ['dckr', 'pat', made(n, 27)].join('_')],
    ['Amazon', (n) => `AKIA${made(n, 16, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567')}`],
    ['Amazon, the secret', (n) => `aws_secret_access_key = ${made(n, 20)}/${made(n + 999, 19)}`],
    ['Azure storage', (n) => `AccountKey=${made(n, 43)}+${made(n + 999, 42)}==`],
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
    ['SendGrid', (n) => ['SG', made(n, 22), made(n + 999, 43)].join('.')],
    ['DigitalOcean', (n) => ['dop', 'v1', made(n, 64, HEX)].join('_')],
    ['Shopify', (n) => ['shpat', made(n, 32, HEX)].join('_')],
    ['Linear', (n) => ['lin', 'api', made(n, 40)].join('_')],
    ['Notion', (n) => ['ntn', made(n, 46)].join('_')],
    ['Telegram', (n) => `123456789:AA${made(n, 33)}`],
    ['a maker that nobody has heard of', (n) => ['qqz', made(n, 48)].join('_')],
    ['a sign-in token', (n) => ['eyJhbGciOiJIUzI1', 'eyJzdWIiOiIxMjM0', made(n, 43)].join('.')],
    ['a private key', () => `${dashes}BEGIN OPENSSH PRIVATE KEY${dashes}`],
    [
      'a password in an address',
      (n) => ['postgres://admin', `${made(n, 9)}@db:5432/shop`].join(':'),
    ],
    ['an address with only a password', (n) => `redis://:${made(n, 20)}@cache:6379`],
    ['openssl rand -hex 32', (n) => `SECRET_KEY=${made(n, 64, HEX)}`],
    ['openssl rand -hex 16', (n) => `encryptionKey: "${made(n, 32, HEX)}"`],
    ['openssl rand -base64 32', (n) => `SECRET_KEY=${made(n, 43, `${LETTERS}+/`)}=`],
    ['a request', (n) => `Authorization: Bearer ${made(n, 40)}`],
    [
      'a request with a name and a password',
      (n) =>
        `Authorization: Basic ${Buffer.from(['admin', made(n, 9)].join(':')).toString('base64')}`,
    ],
    ['a password in JSON', (n) => `"password": "${made(n, 9)}${n}"`],
    ['a password that somebody chose', (n) => `DB_PASSWORD=Sommer${2000 + n}!`],
    ['a password for production', (n) => `PASSWORD_PROD = 'Sommer${2000 + n}'`],
    ['a password in a file of settings', (n) => `password: heron-${100 + n}`],
    ['a password for a command', (n) => `--password Sommer${2000 + n}!`],
    ['a password in XML', (n) => `<password>Sommer${2000 + n}</password>`],
  ])('of %s', (_, key) => {
    for (let seed = 1; seed <= 100; seed++) {
      const text = key(seed);
      const found = whats(`x\n  ${text}\n`);
      expect(found, `seed ${seed}: ${text}`).toEqual([
        expect.stringMatching(/^a (?:key|password|private key)/),
      ]);
      // Others can read the log on GitHub, so it holds only the start.
      expect(found.join()).not.toContain(text.slice(0, 10));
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
      'password: string; token: string',
      'the password has 12 signs, and the token 40',
      'const password = readPassword(2)',
      '--password-file=/run/secrets/db1',
      'password=${DB_PASSWORD_2}',
      'PASSWORD=<your password 1>',
      'token: getAccessTokenFromKeychain2',
      'primaryKey: customer_id_2026',
      'key: node-modules-v3-linux',
      'Basic information about 2 things',
      'http://localhost:3000/@fs/x',
      'https://docs.github.com/en/rest/actions/permissions#get-default-workflow-permissions-for-a-repository-2',
    ])
      expect(whats(text), text).toEqual([]);
  });
});

// What CONTRIBUTING.md says that nobody should rely on. When one of these is found some day, the guide has to
// change with it.
it('the limits that the guide names are the real ones', () => {
  const guide = readFileSync(join(root, 'CONTRIBUTING.md'), 'utf8');
  const [, limits = ''] = guide.split('It does not find these, so look for them yourself:');
  const names = listed('blueheron\nMüller\n');
  for (const [words, text] of [
    ['what is packed', gzipSync(THINGS['a mail address'] ?? '').toString('latin1')],
    ['one without accents', 'Muller'],
    ['does not find `Blue Heron`', 'Blue Heron'],
    ['A password of letters only', 'password: correcthorse'],
    ['a short one', 'password: abc123'],
    ['in the middle of a sentence', 'My password for it is Sommer2026.'],
    ['a list of the files of a backup', ['backup', 'home', 'maria', 'x.txt'].join('/')],
  ] as const) {
    expect(limits).toContain(words);
    expect(look(text, names), text).toEqual([]);
  }
});

describe('mail addresses are found', () => {
  const mailOf = (name: string, place: string) => [name, place].join('@');

  it.each([
    mailOf('maria', 'blue-heron.com'),
    mailOf('maria.lopez+news', 'mail.blue-heron.co.uk'),
    mailOf('MARIA', 'BLUE-HERON.COM'),
    mailOf('jörg', 'müller.de'),
    ['maria', 'blue-heron.com'].join('%40'),
    // Looks like an address for examples, and is not.
    mailOf('maria', 'myexample.com'),
    mailOf('maria', 'example.com.blue-heron.com'),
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
    `pnpm@10.26.2 and ${mailOf('tool', '1.2.x-beta.one')}`,
    mailOf('icon', '2x.png'),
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
    of('/', '..', '..', '..', 'Users', 'maria', 'shop', 'x.js'),
    of('/', '..', '..', 'home', 'maria', 'x'),
    of('/', '~', 'Users', 'maria'),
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
  const names = listed(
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

  it('and nothing else', () => {
    expect(names).toHaveLength(11);
    expect(look('blue sky, a heron, red kites of 1999, C and a C#', names)).toEqual([]);
  });
});
