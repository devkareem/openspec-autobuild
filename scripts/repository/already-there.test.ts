import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, put } from '../../test/helpers.js';
import {
  commit,
  emptyRemote,
  forHooks,
  push,
  script,
  stopped,
  withSearch,
} from './testing/project.js';

const NAMES = '# made up\nBlue Heron\n';
const ready = (names = NAMES) => withSearch(names);

describe('what the main branch there shows already', () => {
  /** Somebody else brings a commit into the main branch on GitHub, and this copy gets it. */
  function merged(folder: string, remote: string, message: string, files = {}, author = 'Test') {
    const other = `${folder} of somebody else`;
    git(folder, 'clone', '--quiet', remote, other);
    for (const [path, text] of Object.entries<string>(files)) put(join(other, path), text);
    git(other, 'add', '-A');
    git(other, '-c', `user.name=${author}`, 'commit', '--quiet', '--allow-empty', '-m', message);
    git(other, 'push', '--quiet', 'origin', 'HEAD:main');
    rmSync(other, { recursive: true });
  }

  it('does not stop a clean branch, and is still listed', async () => {
    const { folder, remote } = await ready();
    merged(
      folder,
      remote,
      'Merge pull request #1 from blue-heron/first',
      { 'old.txt': 'Blue Heron' },
      'Blue Heron',
    );
    merged(folder, remote, 'Clean', { 'old.txt': 'nobody' });
    git(folder, 'fetch', '--quiet');
    git(folder, 'merge', '--quiet', 'origin/main');
    commit(folder, 'Mine', { 'mine.txt': 'fine' });
    const { code, err } = await push(folder, 'origin', 'work');
    expect(code, err).toBe(0);
    expect(err).toContain('Nothing new that is private was found in 4 commits');
    expect(err).toContain('2 private things are in the main branch there already.');
    expect(err).toMatch(/the message of the commit [0-9a-f]{10}: the name in line 2/);
    expect(err).toContain('  old.txt, line 1: the name in line 2');
    expect(err).toContain('make a new one and turn the old one off');
    // What is new still stops, also in the same file, and only that is a finding.
    commit(folder, 'Again', { 'old.txt': 'x\nBlue Heron' });
    expect(await stopped(folder, remote)).toContain(
      'because 1 private thing was found:\n  old.txt, line 2:',
    );
  });

  it('is asked from the remote itself, and not from memory', async () => {
    const { folder, remote } = await ready('');
    commit(folder, 'Add', { 'old.txt': 'Blue Heron' });
    git(folder, 'push', '--quiet', '--no-verify', 'origin', 'work:main');
    put(join(folder, '.autobuild/private-names.txt'), NAMES);
    // The repository was deleted and made again. This copy still remembers the old main branch.
    const again = emptyRemote();
    git(folder, 'push', '--quiet', '--no-verify', again, 'origin/main~1:refs/heads/main');
    git(folder, 'config', 'remote.origin.url', again);
    expect(git(folder, 'log', '--format=%s', '-1', 'origin/main')).toBe('Add\n');
    expect(await stopped(folder, again)).toContain('old.txt, line 1: the name');
    expect((await push(folder, remote, 'work')).code).toBe(0);
  });

  it('does not send anything when the remote does not say what it has', async () => {
    const { folder, remote } = await ready();
    const id = git(folder, 'rev-parse', 'work').trim();
    rmSync(remote, { recursive: true });
    const { code, err } = await script(folder, 'before-push.ts', ['origin', remote], {
      path: forHooks(),
      input: `refs/heads/work ${id} refs/heads/work ${'0'.repeat(40)}\n`,
    });
    expect(code).toBe(1);
    expect(err).toContain(
      `Nothing was pushed, because ${remote} did not say what it has.\n  fatal: `,
    );
    expect(err).toContain('does not appear to be a git repository');
    expect(err).toContain('Next: See if this works, and then push again: git ls-remote origin\n');
  });

  it('needs the newest state of it, and says how to get that', async () => {
    const { folder, remote } = await ready();
    merged(folder, remote, 'For Blue Heron');
    git(folder, 'pull', '--quiet', remote, 'main');
    merged(folder, remote, 'One more');
    const err = await stopped(folder, remote);
    expect(err).toMatch(/Next:\n {2}- Run: git fetch origin\. .+\n {2}- Remove it from your files/);
    git(folder, 'fetch', '--quiet');
    expect((await push(folder, 'origin', 'work')).code).toBe(0);
  });
});
