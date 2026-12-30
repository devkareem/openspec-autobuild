import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, put } from '../../test/helpers.js';
import { commit, push, script, stopped, withSearch } from './testing/project.js';

const ready = () => withSearch('# made up\nBlue Heron\n');

describe('what goes along with the files', () => {
  const tag = (folder: string, name: string, person: string, message: string, on = 'HEAD') =>
    git(folder, '-c', `user.name=${person}`, 'tag', '-a', name, '-m', message, on);

  it.each([
    [
      'its message',
      'v1',
      'the message of the tag v1',
      (folder: string) => tag(folder, 'v1', 'Test', 'For Blue Heron'),
    ],
    [
      'who made it',
      'v2',
      'who made the tag v2',
      (folder: string) => tag(folder, 'v2', 'Blue Heron', 'Fine'),
    ],
    [
      'the tag that it points at',
      'v3',
      'who made the tag v3',
      (folder: string) => {
        tag(folder, 'v2', 'Blue Heron', 'Fine');
        tag(folder, 'v3', 'Test', 'A tag of a tag', 'v2');
      },
    ],
    [
      'its name',
      'blue-heron-1',
      'the name of the tag b…-1',
      (folder: string) => tag(folder, 'blue-heron-1', 'Test', 'Fine'),
    ],
    [
      'the name inside of it',
      'blue-heron-1:refs/tags/v4',
      'the name inside of the tag v4',
      (folder: string) => tag(folder, 'blue-heron-1', 'Test', 'Fine'),
    ],
  ] as const)('searches %s in a tag', async (_, what, where, make) => {
    const { folder, remote } = await ready();
    make(folder);
    const err = await stopped(folder, remote, 'origin', what);
    expect(err).toContain(`${where}: the name in line 2`);
    expect(err).toMatch(/Next: .+git tag -d/);
    expect(err).not.toMatch(/blue.heron(?!-1)/i);
  });

  it('gives advice for who made a tag that helps', async () => {
    const { folder, remote } = await ready();
    tag(folder, 'v2', 'Blue Heron', 'Fine');
    expect(await stopped(folder, remote, 'origin', 'v2')).toContain('git config user.name');
    git(folder, 'tag', '-d', 'v2');
    tag(folder, 'v2', 'Red Kite', 'Fine');
    expect((await push(folder, 'origin', 'v2')).code).toBe(0);
  });

  it('searches the tag that Git keeps in a commit after the merge of a signed tag', async () => {
    const { folder, remote } = await ready();
    const [tree, parent] = [
      git(folder, 'rev-parse', 'HEAD^{tree}'),
      git(folder, 'rev-parse', 'HEAD'),
    ];
    const person = 'Test <test@example.com> 1700000000 +0000';
    const head = `tree ${tree}parent ${parent}author ${person}\ncommitter ${person}\n`;
    const tag = `mergetag object ${parent.trim()}\n type commit\n tag v1\n tagger Blue Heron <a@example.com> 1700000000 +0000\n \n Words\n`;
    put(join(folder, '.git/made-commit'), `${head}${tag}\nMerge a tag\n`);
    const id = git(folder, 'hash-object', '-t', 'commit', '-w', '.git/made-commit').trim();
    git(folder, 'reset', '--quiet', '--hard', id);
    expect(await stopped(folder, remote)).toContain(
      `the tag that was merged with the commit ${id.slice(0, 10)}: the name in line 2`,
    );
  });

  it('says what to do about the name of a branch', async () => {
    const { folder, remote } = await ready();
    commit(folder, 'Fine');
    const err = await stopped(folder, remote, 'origin', 'work:refs/heads/for-blue-heron');
    expect(err).toContain('the name of the branch for-b…: the name in line 2 of your list\n');
    expect(err).toMatch(
      /Next: Give the branch another name there, with: git push .+HEAD:refs\/heads\//,
    );
    expect(err).not.toContain('Take it out of the commits');
    expect((await push(folder, 'origin', 'HEAD:refs/heads/for-somebody')).code).toBe(0);
  });

  it('names one step for each kind of finding', async () => {
    const { folder, remote } = await ready();
    git(
      folder,
      '-c',
      'user.name=Blue Heron',
      'commit',
      '--quiet',
      '--allow-empty',
      '-m',
      'Blue Heron',
    );
    const err = await stopped(folder, remote, 'origin', 'work:refs/heads/blue-heron');
    const [, next = ''] = err.split('\nNext:\n');
    const steps = next.split('\n').filter((line) => line.startsWith('  - '));
    expect(steps).toEqual([
      expect.stringMatching(/^ {2}- Choose what your commits show/),
      expect.stringMatching(/^ {2}- Give the branch another name there/),
      expect.stringMatching(/^ {2}- Remove it from your files/),
    ]);
  });

  it.each(['name', 'email'])(
    'stops at the %s of who committed what another person wrote',
    async (part) => {
      const { folder, remote } = await ready();
      const value = part === 'name' ? 'Blue Heron' : 'x@blue-heron.example.com';
      git(
        folder,
        '-c',
        `committer.${part}=${value}`,
        'commit',
        '--quiet',
        '--allow-empty',
        '-m',
        'x',
      );
      expect(git(folder, 'log', '--format=%an <%ae>', '-1')).toBe('Test <test@example.com>\n');
      const err = await stopped(folder, remote);
      expect(err).toMatch(/who wrote the commit [0-9a-f]{10}: the name in line 2 of your list\n/);
      expect(err).not.toMatch(/blue.heron/i);
      // The step that it names makes one commit with one person in both places.
      expect((await script(folder, 'one-commit.ts', ['x'])).code).toBe(0);
    },
  );

  it('stops at a new author who is on the list, and the steps help', async () => {
    const { folder, remote } = await ready();
    git(folder, 'config', 'user.name', 'Blue Heron');
    git(folder, '-c', 'user.name=Blue Heron', 'commit', '--quiet', '--allow-empty', '-m', 'One');
    put(join(folder, 'a.txt'), 'a');
    git(folder, 'add', '-A');
    git(folder, '-c', 'user.name=Blue Heron', 'commit', '--quiet', '-m', 'Two');
    const err = await stopped(folder, remote);
    expect(err).toMatch(
      /who wrote the commit [0-9a-f]{10}: the name in line 2 of your list, and 1 more place\n/,
    );
    expect(err).toMatch(
      /Next: Choose what your commits show, with: git config user\.name .+pnpm one-commit/,
    );
    expect(err).not.toMatch(/blue.heron/i);
    // Without the first half of the advice, the new commit has the same author.
    await script(folder, 'one-commit.ts', ['What you changed']);
    await stopped(folder, remote);
    git(folder, 'config', 'user.name', 'Red Kite');
    await script(folder, 'one-commit.ts', ['What you changed']);
    const { code, err: more } = await push(folder, 'origin', 'work');
    expect(code, more).toBe(0);
    expect(git(remote, 'log', '--format=%an', 'work')).toBe('Red Kite\nTest\n');
  });
});
