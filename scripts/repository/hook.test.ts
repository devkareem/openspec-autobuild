import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, put, root } from '../../test/helpers.js';
import {
  commit,
  emptyOnGitHub,
  project,
  push,
  script,
  stopped,
  withSearch,
} from './testing/project.js';

const NAMES = 'Blue Heron\n';
const file = (folder: string) => join(folder, '.git/hooks/pre-push');
const own = (folder: string, name: string, text: string) => {
  put(join(folder, '.git/hooks', name), `#!/bin/sh\n${text}\n`);
  chmodSync(join(folder, '.git/hooks', name), 0o755);
};

/** A project with the main branch at its remote and a private name in a commit, and no search yet. */
async function off() {
  const { folder, remote } = await withSearch(NAMES);
  rmSync(file(folder));
  commit(folder, 'x', { 'x.txt': 'Blue Heron' });
  return { folder, remote };
}

describe('turning the search on', () => {
  it('makes one file, says so once, and changes no setting', async () => {
    const { folder, remote } = await off();
    const before = git(folder, 'config', '--local', '--list');
    const first = await script(folder, 'hook.ts');
    expect(first).toMatchObject({ code: 0, err: '' });
    expect(first.out).toContain('From now on, each push');
    expect(first.out).toContain('delete that file');
    expect((await script(folder, 'hook.ts')).out).toContain('The search is on already.');
    expect(git(folder, 'config', '--local', '--list')).toBe(before);
    expect(await stopped(folder, remote)).toContain('x.txt, line 1: the name');
  });

  it('is never done by installing the packages', () => {
    const { scripts } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(
      Object.keys(scripts).filter((name) => /^(?:pre|post)?(?:install|prepare)/.test(name)),
    ).toEqual([]);
  });

  it('keeps every other hook of the person running', async () => {
    const { folder } = await off();
    own(folder, 'pre-commit', 'echo my own check >> checked.txt');
    expect((await script(folder, 'hook.ts')).code).toBe(0);
    commit(folder, 'y');
    expect(existsSync(join(folder, 'checked.txt'))).toBe(true);
  });

  // Whatever is in a pre-push hook of the person, nobody guesses what it does.
  it.each([
    [
      'the search and something behind it',
      'node scripts/repository/before-push.ts "$@"\necho done',
    ],
    [
      'Git LFS in front of the search',
      'git lfs pre-push "$@"\nnode scripts/repository/before-push.ts "$@"',
    ],
    [
      'only a word about the search',
      'echo "remember scripts/repository/before-push.ts and pnpm hook:on"',
    ],
    ['nothing', ''],
  ])('is never claimed next to an own hook with %s', async (_, text) => {
    const { folder } = await off();
    own(folder, 'pre-push', text);
    const before = readFileSync(file(folder), 'utf8');
    const { code, out, err } = await script(folder, 'hook.ts');
    expect({ code, out }).toEqual({ code: 1, out: '' });
    expect(err).toMatch(
      /^This copy has a pre-push hook of its own .+so the search was not turned on\.\nNext: .+pnpm search:private/,
    );
    expect(readFileSync(file(folder), 'utf8')).toBe(before);
  });

  it('is not claimed by the script for GitHub either, which goes on', async () => {
    const folder = project();
    own(folder, 'pre-push', 'node scripts/repository/before-push.ts "$@"\necho done');
    const { code, out } = await emptyOnGitHub().setUp(folder, 'no');
    expect(code).toBe(0);
    expect(out).toContain('so the search was not turned on');
    expect(out).toContain('This is the first push.');
  });

  it.each(['.githooks', 'elsewhere', '', '/'])(
    'is never claimed while Git looks for hooks somewhere else, with core.hooksPath "%s"',
    async (path) => {
      const folder = project();
      mkdirSync(join(folder, 'elsewhere'));
      git(folder, 'config', 'core.hooksPath', path);
      const { code, err } = await script(folder, 'hook.ts');
      expect(code).toBe(1);
      expect(err).toMatch(/^Git looks for hooks in .+ because of the setting core\.hooksPath/);
      expect(err).toContain('git config --unset core.hooksPath');
      expect(git(folder, 'config', '--get', 'core.hooksPath').trim()).toBe(path);
      expect(existsSync(file(folder))).toBe(false);
    },
  );

  it('also stops a push from a branch that is older than the search', async () => {
    const { folder, remote } = await withSearch(NAMES);
    git(folder, 'switch', '--quiet', '--orphan', 'old');
    commit(folder, 'Before there was a search', { 'x.txt': 'Blue Heron' });
    const err = await stopped(folder, remote, 'origin', 'old');
    expect(err).toContain('because this branch does not have the search for private things');
    expect(err).toMatch(/Next: .+git merge/);
  });

  it('works in each working folder of the repository', async () => {
    const { folder, remote } = await withSearch(NAMES);
    const second = `${folder} 2`;
    git(folder, 'worktree', 'add', '--quiet', second, '-b', 'second');
    commit(second, 'x', { 'x.txt': 'Blue Heron' });
    expect(await stopped(second, remote, 'origin', 'second')).toContain('x.txt, line 1: the name');
    expect((await script(second, 'hook.ts')).out).toContain('The search is on already.');
  });

  it('says that nothing was searched when nothing new is sent', async () => {
    const { folder } = await withSearch(NAMES);
    commit(folder, 'Fine');
    expect((await push(folder, 'origin', 'work')).err).toContain('Nothing private was found');
    expect((await push(folder, 'origin', 'work')).err).toContain(
      'Nothing new is sent, so nothing was searched.',
    );
  });

  it.skipIf(process.platform === 'win32')(
    'repairs its file when it may not be started',
    async () => {
      const { folder, remote } = await withSearch(NAMES);
      commit(folder, 'x', { 'x.txt': 'Blue Heron' });
      chmodSync(file(folder), 0o644);
      expect((await script(folder, 'hook.ts')).out).toContain('From now on');
      expect(await stopped(folder, remote)).toContain('x.txt, line 1: the name');
    },
  );

  it('is on when core.hooksPath is only another way to write the usual folder', async () => {
    const { folder, remote } = await off();
    git(folder, 'config', 'core.hooksPath', './.git/hooks');
    expect((await script(folder, 'hook.ts')).code).toBe(0);
    expect(await stopped(folder, remote)).toContain('x.txt, line 1: the name');
  });

  it.each([
    ['an older text', (text: string) => text.replace('would be sent', 'is sent')],
    [
      'something that lets every push through',
      (text: string) => text.replace('exec node', 'exit 0\nexec node'),
    ],
  ])('brings its own file up to date when it has %s', async (_, change) => {
    const { folder, remote } = await off();
    expect((await script(folder, 'hook.ts')).code).toBe(0);
    const right = readFileSync(file(folder), 'utf8');
    writeFileSync(file(folder), change(right));
    const { code, out } = await script(folder, 'hook.ts');
    expect(code).toBe(0);
    expect(out).toContain('From now on, each push');
    expect(readFileSync(file(folder), 'utf8')).toBe(right);
    expect(await stopped(folder, remote)).toContain('x.txt, line 1: the name');
  });
});
