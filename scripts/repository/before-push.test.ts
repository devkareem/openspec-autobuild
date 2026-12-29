import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, put, root } from '../../test/helpers.js';
import { branchesOf, commit, followGuide, push, stopped, withSearch } from './testing/project.js';

const NAMES = '# made up\nBlue Heron\n';
const home = ['', 'home', 'maria', 'shop'].join('/');

const ready = (names: string | null = NAMES) => withSearch(names);

describe('Private things are found before a push', () => {
  it('A name in an old commit', async () => {
    const { folder, remote } = await ready();
    const bad = commit(folder, 'Add plans', { 'docs/plans.md': 'one\ntwo\nfor blue-heron\n' });
    rmSync(join(folder, 'docs/plans.md'));
    commit(folder, 'Remove plans');
    commit(folder, 'More', { 'a.txt': 'a' });
    commit(folder, 'Even more', { 'b.txt': 'b' });
    const err = await stopped(folder, remote);
    expect(err).toContain('Nothing was pushed, because 1 private thing was found:');
    expect(err).toContain(
      `  docs/plans.md, line 3: the name in line 2 of your list, since the commit ${bad.slice(0, 10)}\n`,
    );
    expect(err).toMatch(/\nNext: Take it out of the commits, .+CONTRIBUTING\.md/);
    // The message can be pasted somewhere, so it does not repeat the name.
    expect(err).not.toMatch(/blue.heron/i);
  });

  it.each([
    [
      'the message of a commit',
      (folder: string) => commit(folder, 'x\n\nAs Blue Heron asked'),
      /the message of the commit [0-9a-f]{10}: the name/,
    ],
    [
      'the name of a file',
      (folder: string) => commit(folder, 'x', { 'docs/BlueHeron.md': 'x' }),
      /the name of the file docs\/B…\.md: the name in line 2 of your list, since the commit [0-9a-f]{10}\n/,
    ],
    [
      'a file as it is now',
      (folder: string) => commit(folder, 'x', { 'a b (é).txt': 'Blue Heron' }),
      /a b \(é\)\.txt, line 1: the name/,
    ],
    [
      'a home folder',
      (folder: string) => commit(folder, 'x', { 'log.txt': `at ${home}/x.js` }),
      /log\.txt, line 1: the home folder of a person \(m…\)/,
    ],
    [
      'a mail address',
      (folder: string) => commit(folder, `x\n\nFrom ${['maria', 'heron.com'].join('@')}`),
      /the message of the commit .+: a mail address \(m…\)/,
    ],
    [
      'a key',
      (folder: string) =>
        commit(folder, 'x', { '.env.example': ['sk', 'ant', 'a1b2c3'].join('-') }),
      /\.env\.example, line 1: a key of an AI service \(sk-a…\)/,
    ],
  ])('finds something in %s', async (_, make, message) => {
    const { folder, remote } = await ready();
    make(folder);
    commit(folder, 'Something else', { 'c.txt': 'c' });
    expect(await stopped(folder, remote)).toMatch(message);
  });

  it('finds what came in with a merge, and what the merge itself added', async () => {
    const { folder, remote } = await ready();
    git(folder, 'switch', '--quiet', '-c', 'side');
    const side = commit(folder, 'Side', { 'side.txt': 'Blue Heron' });
    git(folder, 'switch', '--quiet', 'work');
    commit(folder, 'Here', { 'here.txt': 'x' });
    git(folder, 'merge', '--quiet', '--no-commit', 'side');
    const merge = commit(folder, 'Merge', { 'here.txt': 'x\nBlue Heron' });
    commit(folder, 'Clean', { 'here.txt': 'x', 'side.txt': 'y' });
    const err = await stopped(folder, remote);
    expect(err).toMatch(new RegExp(`  side\\.txt, line 1: .+ ${side.slice(0, 10)}\n`));
    expect(err).toContain(
      `  here.txt, line 2: the name in line 2 of your list, since the commit ${merge.slice(0, 10)}\n`,
    );
  });

  it('searches the name of another repository inside of this one', async () => {
    const { folder, remote } = await ready();
    const id = git(folder, 'rev-parse', 'HEAD').trim();
    git(folder, 'update-index', '--add', '--cacheinfo', `160000,${id},parts/blue-heron`);
    git(folder, 'commit', '--quiet', '-m', 'Add a part');
    expect(await stopped(folder, remote)).toContain('the name of the file parts/b…: the name');
  });

  it('The list itself', async () => {
    // In this repository: only the note where the list is expected, and Git ignores it.
    expect(
      git(root, 'ls-files')
        .split('\n')
        .filter((path) => /private-names/i.test(path)),
    ).toEqual([]);
    expect(git(root, 'check-ignore', '.autobuild/private-names.txt').trim()).toBe(
      '.autobuild/private-names.txt',
    );
    expect(readFileSync(join(root, 'CONTRIBUTING.md'), 'utf8')).toMatch(
      /Make the file `\.autobuild\/private-names\.txt` with one name on each line/,
    );
    // Somebody who adds it with force does not get far, also when it holds no name.
    const { folder, remote } = await ready('# nobody\n');
    git(folder, 'add', '--force', '.autobuild/private-names.txt');
    commit(folder, 'Add the list');
    expect(await stopped(folder, remote)).toContain('a list of private names itself');
  });

  it('does not push without the list, and says how to make it', async () => {
    const { folder, remote } = await ready(null);
    commit(folder, 'Fine');
    const err = await stopped(folder, remote);
    expect(err).toContain('The list of private names is missing');
    expect(err).toMatch(/Next: Make the file .+private-names\.txt with one name on each line/);
  });

  it('stops when the list is written in a way that it cannot read for sure', async () => {
    const { folder, remote } = await ready();
    // Windows PowerShell 5.1 writes one byte for a letter with an accent, and which one depends on the computer.
    writeFileSync(
      join(folder, '.autobuild/private-names.txt'),
      Buffer.from('Café Größe\r\n', 'latin1'),
    );
    commit(folder, 'x', { 'a.txt': 'made for Café Größe' });
    const err = await stopped(folder, remote);
    expect(err).toContain('is not saved as UTF-8');
    expect(err).toMatch(/Next: Save it again as UTF-8/);
    expect(err).not.toContain('Nothing private was found');
  });

  it('uses the list of the first folder in a second working folder', async () => {
    const { folder, remote } = await ready();
    const second = `${folder} 2`;
    git(folder, 'worktree', 'add', '--quiet', second, '-b', 'second');
    commit(second, 'x', { 'x.txt': 'Blue Heron' });
    expect(await stopped(second, remote, 'origin', 'second')).toContain('x.txt, line 1: the name');
  });

  it('does not call a part of the history the whole', async () => {
    const { folder, remote } = await ready();
    const shallow = `${folder} short`;
    commit(folder, 'One more');
    git(
      folder,
      'clone',
      '--quiet',
      '--depth',
      '1',
      '--branch',
      'work',
      `file://${folder.replaceAll('\\', '/')}`,
      shallow,
    );
    put(join(shallow, '.autobuild/private-names.txt'), NAMES);
    git(shallow, 'config', 'core.hooksPath', '.githooks');
    git(shallow, 'remote', 'set-url', 'origin', remote);
    const err = await stopped(shallow, remote);
    expect(err).toContain('has only a part of the history');
    expect(err).toContain('git fetch --unshallow');
  });

  it('lets the push through after the steps of the guide, and keeps the work of others', async () => {
    const { folder, remote } = await ready();
    commit(folder, 'Add a plan', {
      'plan.md': 'for Blue Heron',
      'mine.txt': 'one',
      'docs/BlueHeron.md': 'about the client',
    });
    // Somebody else changes the main branch in the meantime, and this copy knows it.
    const other = `${folder} of somebody else`;
    git(folder, 'clone', '--quiet', remote, other);
    commit(other, 'Theirs', { 'theirs.txt': 'theirs' });
    git(other, 'push', '--quiet', 'origin', 'HEAD:main');
    git(folder, 'fetch', '--quiet');
    commit(folder, 'More', { 'mine.txt': 'two' });
    expect(await stopped(folder, remote)).toContain(
      'CONTRIBUTING.md says how, under "When the search finds something"',
    );
    expect(readFileSync(join(root, 'CONTRIBUTING.md'), 'utf8')).toContain(
      '\n## When the search finds something\n',
    );

    rmSync(join(folder, 'plan.md'));
    // The name of a file is changed outside of Git, so the new one is a new file for it.
    renameSync(join(folder, 'docs/BlueHeron.md'), join(folder, 'docs/client.md'));
    await followGuide(folder, 'It is in the commits of your branch');
    const { code, err } = await push(folder, 'origin', 'work');
    expect(code, err).toBe(0);
    expect(git(remote, 'log', '--format=%s', 'work')).toBe('What you changed\nStart\n');
    // The proposed change has only the own work in it, and takes nothing away.
    expect(git(remote, 'diff', '--name-status', 'main...work')).toBe(
      'A\tdocs/client.md\nA\tmine.txt\n',
    );
    expect(git(folder, 'status', '--short')).toBe('');
    git(folder, 'merge', '--quiet', 'origin/main');
    expect(git(folder, 'ls-files', 'theirs.txt', 'mine.txt', 'plan.md')).toBe(
      'mine.txt\ntheirs.txt\n',
    );
  });

  it('lets a clean branch through, with a word about pictures', async () => {
    const { folder, remote } = await ready();
    writeFileSync(join(folder, 'picture.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13]));
    commit(folder, 'Clean', { 'a.txt': 'Write to test@example.com' });
    const { code, err } = await push(folder, 'origin', 'work');
    expect(code, err).toBe(0);
    expect(err).toMatch(/Nothing private was found in 2 commits and \d+ files\./);
    expect(err).toContain(
      'The search cannot read all of this file, such as what a picture shows. Look at it yourself: picture.png',
    );
    expect(branchesOf(remote)).toEqual(['refs/heads/main', 'refs/heads/work']);
    // It can be deleted again. Nothing is sent then.
    expect((await push(folder, 'origin', '--delete', 'work')).code).toBe(0);
  });
});
