import { readFileSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, put, root } from '../../test/helpers.js';
import { commit, connected, project, script, stopped, withSearch } from './testing/project.js';

const NAMES = '# made up\nBlue Heron\n';
const home = ['', 'home', 'maria', 'shop'].join('/');

describe('the search at any time', () => {
  it('finds what is not committed yet, and leaves ignored files out', async () => {
    const folder = project({ names: NAMES });
    put(join(folder, 'node_modules/x.txt'), 'Blue Heron');
    expect((await script(folder, 'search.ts')).code).toBe(0);
    put(join(folder, 'new.txt'), 'Blue Heron');
    const { code, err } = await script(folder, 'search.ts');
    expect(code).toBe(1);
    expect(err).toContain('  new.txt, line 1: the name in line 2 of your list\n');
    expect(err).toContain('Next: Remove it from the files before you commit them.');
    commit(folder, 'Too late');
    expect((await script(folder, 'search.ts')).err).toMatch(
      /Next: Remove it from your files, and make one new commit .+pnpm one-commit/,
    );
  });

  it('goes on when a file was deleted and that is not committed yet', async () => {
    const folder = project({ names: NAMES });
    commit(folder, 'x', { 'old.txt': 'fine' });
    rmSync(join(folder, 'old.txt'));
    const { code, err } = await script(folder, 'search.ts');
    expect(code, err).toBe(0);
    put(join(folder, 'new.txt'), 'Blue Heron');
    expect((await script(folder, 'search.ts')).err).toContain('  new.txt, line 1: ');
  });

  it('searches any folder as the check on GitHub does, and says how much it read', async () => {
    const folder = project({ names: null });
    put(join(folder, 'report/a.txt'), 'fine');
    put(join(folder, 'report/deep/b.txt'), 'fine');
    const search = () => script(folder, 'search.ts', ['--folder', 'report']);
    const fine = await search();
    expect(fine.code, fine.err).toBe(0);
    expect(fine.out).toContain('Nothing private was found in 0 commits and 2 files.');
    put(join(folder, 'report/deep/b.txt'), home);
    const { code, out, err } = await search();
    expect({ code, out }).toEqual({ code: 1, out: '' });
    expect(err).toContain('  deep/b.txt, line 1: the home folder');
    expect(err).toContain('Next: Do not pass these files on.');
  });

  it('says before the push what the push would say, also about who wrote it', async () => {
    const { folder, remote } = await withSearch(NAMES);
    git(folder, '-c', 'user.name=Blue Heron', 'commit', '--quiet', '--allow-empty', '-m', 'Fine');
    const { code, err } = await script(folder, 'search.ts');
    expect(code).toBe(1);
    const list = err.slice(err.indexOf(':\n') + 2);
    expect(list).toMatch(/^ {2}who wrote the commit [0-9a-f]{10}: the name in line 2/);
    // Word for word the same, without the line of Git.
    expect((await stopped(folder, remote)).replace(/error: failed to push.*\n/, '')).toContain(
      list,
    );
  });

  it('is about the branch, and leaves tags to the push of them, as the guide says', async () => {
    const { folder, remote } = await withSearch(NAMES);
    commit(folder, 'Fine');
    git(folder, 'tag', '-a', 'v1', '-m', 'for Blue Heron');
    expect((await script(folder, 'search.ts')).code).toBe(0);
    expect(await stopped(folder, remote, '--follow-tags', 'origin', 'work')).toContain(
      'the message of the tag v1',
    );
    expect(readFileSync(join(root, 'CONTRIBUTING.md'), 'utf8')).toContain(
      'It says what a push of your branch would say. Tags are searched when you push them.',
    );
  });

  it('says before the first push that somebody on the list wrote commits, and that it asks then', async () => {
    const folder = project({ names: NAMES });
    git(folder, '-c', 'user.name=Blue Heron', 'commit', '--quiet', '--allow-empty', '-m', 'Fine');
    const { code, out } = await script(folder, 'search.ts');
    expect(code).toBe(0);
    expect(out).toMatch(/who wrote the commit [0-9a-f]{10}: the name in line 2/);
    expect(out).toContain('pnpm github');
  });

  it('never repeats what it found, also not from the title of a commit', async () => {
    const folder = project({ names: NAMES });
    const mail = ['maria', 'heron.com'].join('@');
    const id = commit(folder, `Blue Heron: ask ${mail}`, {
      'Blue Heron/a.txt': `Blue Heron ${mail}`,
    });
    for (const args of [[], ['--general']]) {
      const { code, err } = await script(folder, 'search.ts', args);
      expect(code).toBe(1);
      expect(err).toContain(`line 1: a mail address (m…), since the commit ${id.slice(0, 10)}\n`);
      expect(err).not.toContain(mail);
      if (!args.length) expect(err).not.toMatch(/blue.heron/i);
    }
  });

  it('knows what is in the main branch already, also in the check on GitHub', async () => {
    const folder = project({ names: NAMES });
    const mail = ['maria', 'heron.com'].join('@');
    const first = git(folder, 'rev-parse', 'HEAD').trim();
    commit(folder, `Merge pull request #1\n\nAsk ${mail}`);
    connected(folder);
    const search = (...args: string[]) => script(folder, 'search.ts', ['--general', ...args]);
    // Nobody can take it back, so it stops nothing: on the main branch, on a new one, and with a commit.
    for (const step of [
      () => undefined,
      () => git(folder, 'switch', '--quiet', '-c', 'work'),
      () => commit(folder, 'Fine', { 'a.txt': 'a' }),
    ]) {
      step();
      const { code, out, err } = await search();
      expect({ code, err }).toEqual({ code: 0, err: '' });
      expect(out).toContain('1 private thing is in the main branch there already.');
    }
    commit(folder, 'Not fine', { 'b.txt': mail });
    const bad = await search();
    expect(bad.code).toBe(1);
    expect(bad.err).toContain('1 private thing was found:\n  b.txt, line 1: a mail address (m…)');

    // After a push to the main branch itself, GitHub says what was there before.
    git(folder, 'switch', '--quiet', 'main');
    for (const before of [first, '0'.repeat(40)]) {
      const { code, err } = await search('--since', before);
      expect(code).toBe(1);
      expect(err).toContain('the message of the commit');
      expect(err).toMatch(/Next: Nobody can take back what is in the main branch there\./);
      expect(err).not.toContain('one-commit');
    }
    expect((await search('--since', 'main')).code).toBe(0);
    expect((await search('--since', '')).code).toBe(0);
  });

  it.skipIf(process.platform === 'win32')('reads where a link goes', async () => {
    const folder = project();
    symlinkSync(home, join(folder, 'link'));
    expect((await script(folder, 'search.ts')).err).toContain('link, line 1: the home folder');
  });

  it('says what is wrong with a command, and does not call that a clean search', async () => {
    const folder = project();
    for (const [args, message] of [
      [['--generl'], /^Unknown option '--generl'\.\nNext: Use no option, or --general/],
      [['--folder', 'nowhere'], /^There is no folder nowhere, so nothing was searched\.\nNext: /],
    ] as const)
      expect(await script(folder, 'search.ts', [...args])).toMatchObject({
        code: 1,
        out: '',
        err: expect.stringMatching(message) as string,
      });
  });

  it('works without the list as on GitHub, and says so', async () => {
    const folder = project({ names: null });
    const { code, out } = await script(folder, 'search.ts', ['--general']);
    expect(code).toBe(0);
    expect(out).toContain('Private names were not searched.');
    commit(folder, 'x', { 'log.txt': home });
    expect((await script(folder, 'search.ts', ['--general'])).code).toBe(1);
  });
});
