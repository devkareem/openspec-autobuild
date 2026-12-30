// What a session does to the repository of a project. For the program these are ordinary files.
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { commitAll, git, newFolder, put } from '../../test/helpers.js';
import { isThere, project, putBack, review, truthOf, tryGit } from '../../test/reviewer.js';

const windows = process.platform === 'win32';

/** Changes one byte in the middle of every file in the store, in its place. */
function damageStore(folder: string): void {
  const store = join(folder, '.git/objects');
  for (const entry of readdirSync(store, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    const content = readFileSync(file);
    const at = content.length >> 1;
    content.writeUInt8((content.readUInt8(at) + 1) % 256, at);
    chmodSync(file, 0o644);
    writeFileSync(file, content);
  }
}

describe('Read-only sessions cannot edit', () => {
  it.each<[string, (folder: string) => void, string]>([
    [
      'a merge',
      (f) => {
        tryGit(f, 'merge', '--no-commit', '--no-ff', 'draft');
      },
      'MERGE_HEAD',
    ],
    [
      'a revert',
      (f) => {
        tryGit(f, 'revert', '--no-commit', 'HEAD');
      },
      'REVERT_HEAD',
    ],
    [
      'a bisect',
      (f) => {
        tryGit(f, 'bisect', 'start');
      },
      'BISECT_START',
    ],
    [
      'a rebase',
      (f) => {
        tryGit(f, 'rebase', '--exec', 'exit 1', '--autostash', 'draft');
      },
      'rebase-merge/done',
    ],
  ])('nor leave %s unfinished', async (_, change, mark) => {
    const folder = project();
    git(folder, 'reset', '--quiet', '--hard');
    const { setAside } = await putBack(change, folder);
    expect(setAside).toContain(`.git/${mark}`);
    // The next commit has one parent, as the person expects.
    put(join(folder, 'next.txt'), 'x');
    commitAll(folder);
    expect(git(folder, 'log', '-1', '--format=%P').trim().split(' ')).toHaveLength(1);
  });

  it('nor give up what a person has not finished', async () => {
    const folder = project();
    git(folder, 'reset', '--quiet', '--hard');
    tryGit(folder, 'merge', '--no-commit', '--no-ff', 'draft');
    expect(isThere(folder, '.git/MERGE_HEAD')).toBe(true);
    await putBack((f) => {
      tryGit(f, 'merge', '--abort');
    }, folder);
    expect(git(folder, 'status')).toContain('you are still merging');
  });

  it('nor names in Git that lead to other names', async () => {
    const folder = project();
    const remote = newFolder('remote');
    git(remote, 'init', '--quiet', '--bare', '-b', 'main');
    git(folder, 'remote', 'add', 'origin', remote);
    git(folder, 'push', '--quiet', 'origin', 'main');
    const setHead = (how: string) => (f: string) => {
      tryGit(f, 'remote', 'set-head', 'origin', how);
    };
    const { setAside } = await putBack(setHead('--auto'), folder);
    expect(setAside).toContain('.git/refs/remotes/origin/HEAD');
    expect(git(folder, 'for-each-ref')).toContain('refs/remotes/origin/main');
    setHead('--auto')(folder);
    await putBack(setHead('--delete'), folder);
    const leadsTo = git(folder, 'symbolic-ref', 'refs/remotes/origin/HEAD');
    expect(leadsTo.trim()).toBe('refs/remotes/origin/main');
  });

  it('nor add a branch with a worktree', async () => {
    const tree = join(newFolder('trees'), 'tree');
    const { setAside, text } = await putBack((f) => {
      git(f, 'worktree', 'add', '--quiet', '-b', 'review-tmp', tree);
      git(f, 'worktree', 'add', '--quiet', '-b', 'inside', join(f, 'tree'));
    });
    expect(setAside).toEqual(
      expect.arrayContaining([
        ...['.git/refs/heads/review-tmp', '.git/refs/heads/inside', 'tree/c.txt'],
      ]),
    );
    expect(text).not.toContain('This changed too');
  });

  it.each<[string, (folder: string) => void]>([
    ['all are dropped', (f) => git(f, 'stash', 'clear')],
    ['only an older one is dropped', (f) => git(f, 'stash', 'drop', '--quiet', 'stash@{1}')],
    ['the newest one is dropped', (f) => git(f, 'stash', 'drop', '--quiet')],
    [
      'a new one is made',
      (f) => {
        put(join(f, 'both.txt'), 'for a stash\n');
        git(f, 'stash', 'push', '--quiet', '-m', 'mine');
      },
    ],
  ])('nor the stashes of a person: %s', async (_, change) => {
    const folder = newFolder();
    put(join(folder, 'both.txt'), 'one end\nanother\r\n');
    commitAll(folder);
    for (const text of ['first', 'second "one" é', 'third']) {
      put(join(folder, 'both.txt'), text);
      git(folder, 'stash', 'push', '--quiet', '-m', text);
    }
    // With their times, which only the list of stashes itself has.
    const stashes = () => git(folder, 'stash', 'list', '--date=raw', '--format=%H %gn %ge %gd %gs');
    const before = stashes();
    const { setAside } = await putBack(change, folder);
    expect(setAside).toContain('.git/logs/refs/stash');
    expect(stashes()).toBe(before);
    expect(git(folder, 'show', 'stash@{1}:both.txt')).toBe('second "one" é');
  });

  it('nor the settings and hooks of Git', async () => {
    const folder = project();
    put(join(folder, '.git/hooks/pre-commit'), '#!/bin/sh\nexit 0\n');
    put(join(folder, '.git/hooks/old'), 'old\n');
    const { setAside, kept } = await putBack((f) => {
      git(f, 'config', 'core.hooksPath', 'elsewhere');
      put(join(f, '.git/hooks/pre-commit'), '#!/bin/sh\necho changed\n');
      put(join(f, '.git/hooks/pre-push'), 'new\n');
      rmSync(join(f, '.git/hooks/old'));
      // This would hide a new file from everybody who only asks Git.
      put(join(f, '.git/info/exclude'), 'secretly.txt\n');
      put(join(f, 'secretly.txt'), 'new\n');
    }, folder);
    expect(setAside).toEqual([
      ...['.git/config', '.git/hooks/old', '.git/hooks/pre-commit', '.git/hooks/pre-push'],
      ...['.git/info/exclude', 'secretly.txt'],
    ]);
    expect(kept('of-git/config')).toContain('hooksPath = elsewhere');
  });

  it('also when the settings make the repository unusable', async () => {
    const { setAside } = await putBack((f) => {
      put(join(f, '.git/config'), '[core]\n\tbare = true\n[broken\n');
      put(join(f, 'src/one.txt'), 'changed\n');
    });
    expect(setAside).toEqual(['.git/config', 'src/one.txt']);
  });

  it('nor hide a file from Git', async () => {
    const folder = project();
    const { setAside } = await putBack(
      (f) => git(f, 'update-index', '--assume-unchanged', 'both.txt'),
      folder,
    );
    expect(setAside).toEqual(['.git/index']);
    put(join(folder, 'both.txt'), 'changed later\n');
    expect(git(folder, 'status', '--porcelain')).toContain(' M both.txt');
  });

  it('while only looking at the state is no change, although Git writes a file for it', async () => {
    const folder = project();
    // Its time is new to Git, as after a pause.
    utimesSync(join(folder, 'c.txt'), 1_700_000_000, 1_700_000_000);
    const before = readFileSync(join(folder, '.git/index'));
    let isWritten = false;
    const { result } = await review(folder, (f) => {
      git(f, 'status');
      isWritten = !readFileSync(join(f, '.git/index')).equals(before);
    });
    expect(isWritten).toBe(true);
    expect(result).toMatchObject({ setAside: [], stays: [] });
  });

  it('nor make Git blind for a change that it had not noticed yet', async () => {
    const folder = project();
    git(folder, 'config', 'core.trustctime', 'false');
    // All in the same second. Then Git looks at the content, but only as long as its own file is not newer.
    const at = 1_700_000_000;
    const write = (text: string) => {
      put(join(folder, 'c.txt'), text);
      utimesSync(join(folder, 'c.txt'), at, at);
    };
    write('1\n');
    git(folder, 'add', 'c.txt');
    write('2\n');
    utimesSync(join(folder, '.git/index'), at, at);
    await putBack((f) => git(f, 'add', 'both.txt', 'staged.txt'), folder);
    expect(git(folder, 'diff', '--name-only')).toContain('c.txt');
  });

  it.each<[string, (folder: string) => void]>([
    [
      'without HEAD',
      (f) => {
        rmSync(join(f, '.git/HEAD'));
      },
    ],
    [
      'with a folder as HEAD',
      (f) => {
        rmSync(join(f, '.git/HEAD'));
        put(join(f, '.git/HEAD/x'), '');
      },
    ],
    [
      'with a link as HEAD',
      (f) => {
        rmSync(join(f, '.git/HEAD'));
        // With some settings, Git itself makes such a link. On Windows, only a link to a folder is free for all.
        symlinkSync(windows ? newFolder() : 'refs/heads/draft', join(f, '.git/HEAD'), 'junction');
      },
    ],
    [
      'without the HEAD of a submodule',
      (f) => {
        rmSync(join(f, '.git/modules/part/HEAD'));
      },
    ],
    [
      'of which only the store is left',
      (f) => {
        for (const name of readdirSync(join(f, '.git')))
          if (name !== 'objects' && name !== 'modules')
            rmSync(join(f, '.git', name), { recursive: true });
      },
    ],
    [
      'whose commits are in another place now',
      (f) => {
        renameSync(join(f, '.git/objects'), join(f, '.git/objects-2'));
      },
    ],
    [
      'whose store has another case now',
      (f) => {
        renameSync(join(f, '.git/objects'), join(f, '.git/Objects'));
      },
    ],
    [
      'that is somewhere else, with a new one in its place',
      (f) => {
        renameSync(join(f, '.git'), join(f, 'git-2'));
        git(f, 'init', '--quiet');
      },
    ],
    [
      'that is behind a link now',
      (f) => {
        renameSync(join(f, '.git'), `${f}-git`);
        symlinkSync(`${f}-git`, join(f, '.git'), 'junction');
      },
    ],
    [
      'that is gone',
      (f) => {
        rmSync(join(f, '.git'), { recursive: true, force: true });
      },
    ],
    // All of these are only named by a branch, a stash or a history, so "git status" does not miss them.
    ['in which one byte of each stored file is different', damageStore],
    ['that was cleaned up', (f) => git(f, 'gc', '--quiet')],
    [
      'whose history was removed, and what only that still named',
      (f) => {
        git(f, 'stash', 'drop', '--quiet', 'stash@{1}');
        git(f, 'switch', '--quiet', '--detach', '--force', 'draft');
        git(f, 'branch', '--quiet', '-D', 'main');
        git(f, 'reflog', 'expire', '--expire=now', '--all');
        git(f, 'gc', '--quiet', '--prune=now');
      },
    ],
  ])('nor lose a commit in a repository %s', async (_, change) => {
    const folder = project();
    for (const text of ['first', 'second']) {
      put(join(folder, 'both.txt'), text);
      git(folder, 'stash', 'push', '--quiet', '-m', text);
    }
    const inner = newFolder('part');
    commitAll(inner);
    git(folder, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', inner, 'part');
    const all = git(folder, 'log', '--all', '--reflog', '--format=%H');
    const { result } = await putBack(change, folder);
    expect(result).toMatchObject({ outcome: 'done', stays: [] });
    expect(result.setAside.length).toBeGreaterThan(0);
    git(folder, 'fsck', '--full');
    git(join(folder, 'part'), 'fsck', '--full');
    expect(git(folder, 'log', '--all', '--reflog', '--format=%H')).toBe(all);
  });

  it('A stored commit was damaged, and the person learns it', async () => {
    const folder = project();
    const { result, text } = await putBack((f) => {
      damageStore(f);
      put(join(f, 'both.txt'), 'changed');
    }, folder);
    // Thousands of names would hide the others.
    expect(result.setAside).toEqual(['both.txt', '.git/objects/']);
    expect(text).toContain(
      'It may only read, and changed: both.txt, .git/objects/. This was put back. Its versions are in 001-review-set-aside-1',
    );
    git(folder, 'switch', '--quiet', '--force', 'draft');
    // Git would look for commits in a folder that somebody else can fill.
    const borrowed = await putBack((f) => {
      put(join(f, '.git/objects/info/alternates'), `${newFolder('other')}/gone\n`);
      // The large files of Git LFS have such names too.
      for (const name of ['ab/cd/abcd1', 'ab/cd/abcd2'])
        put(join(f, '.git/lfs/objects', name), 'x');
    }, folder);
    expect(borrowed.setAside).toEqual(['.git/lfs/objects/', '.git/objects/']);
    expect(borrowed.kept('of-git/objects/info/alternates')).toContain('gone');
  });

  it('nor lose anything in a partial clone, and nothing is downloaded for that', async () => {
    const origin = newFolder('origin');
    for (const text of ['one', 'two']) {
      put(join(origin, 'a.txt'), text);
      commitAll(origin);
    }
    git(origin, 'config', 'uploadpack.allowFilter', 'true');
    const folder = join(newFolder('clones'), 'clone');
    const from = `file://${windows ? '/' : ''}${origin.replaceAll('\\', '/')}`;
    git(origin, 'clone', '--quiet', '--filter=blob:none', from, folder);
    put(join(folder, 'mine.txt'), 'mine\n');
    commitAll(folder);
    const clean = (f: string) => git(f, 'gc', '--quiet', '--prune=now');
    // What the clone has left out is still left out afterward, also when it could be had.
    const missing = () => git(folder, 'rev-list', '--objects', '--all', '--missing=print');
    const before = missing();
    expect(before).toMatch(/^\?/m);
    expect((await putBack(clean, folder)).result).toMatchObject({ outcome: 'done', stays: [] });
    // Nobody can be asked for it now.
    renameSync(origin, `${origin}-away`);
    expect((await putBack(clean, folder)).result).toMatchObject({ outcome: 'done', stays: [] });
    expect(missing()).toBe(before);
  });

  it('nor get something downloaded by what it leaves behind', async () => {
    const origin = newFolder('origin');
    for (const name of ['a.txt', 'deep/.gitignore', 'deep/x.txt'])
      put(join(origin, name), `made/\n# ${name}\n`);
    commitAll(origin);
    git(origin, 'config', 'uploadpack.allowFilter', 'true');
    const folder = join(newFolder('clones'), 'clone');
    const from = `file://${windows ? '/' : ''}${origin.replaceAll('\\', '/')}`;
    git(origin, 'clone', '--quiet', '--filter=blob:none', '--sparse', from, folder);
    expect(existsSync(join(folder, 'deep'))).toBe(false);
    // The rules for this folder were left out, and Git would get them now.
    const { setAside } = await putBack((f) => {
      put(join(f, 'deep/made/new.txt'), 'new');
    }, folder);
    expect(setAside).toEqual(['deep/made/new.txt']);
  });

  it('nor get a program started by what it leaves behind', async () => {
    const folder = project();
    const file = join(newFolder('proof'), 'ran');
    // Git starts such a filter when somebody asks which files are different.
    const filter = `sh -c 'echo ran >> "${file.replaceAll('\\', '/')}"; cat'`;
    const withFilter = (f: string) => {
      put(join(f, '.gitattributes'), '* filter=made-up\n');
      put(join(f, 'x.txt'), 'one\n');
      commitAll(f);
      git(f, 'config', 'filter.made-up.clean', filter);
      git(f, 'config', 'core.fsmonitor', `echo ran >> "${file.replaceAll('\\', '/')}"; false`);
      put(join(f, 'x.txt'), 'two\n');
    };
    withFilter(folder);
    const { setAside } = await putBack((f) => {
      mkdirSync(join(f, 'made'));
      withFilter(join(f, 'made'));
      put(join(f, 'x.txt'), 'six\n');
    }, folder);
    expect(setAside).toEqual(expect.arrayContaining(['made/x.txt', 'x.txt']));
    expect(existsSync(file)).toBe(false);
    // It would have been started.
    git(folder, 'status');
    expect(existsSync(file)).toBe(true);
  });

  it('and does not bring back a lock that is gone', async () => {
    const folder = project();
    put(join(folder, '.git/index.lock'), '');
    const { setAside } = await review(folder, (f) => {
      rmSync(join(f, '.git/index.lock'));
      put(join(f, '.git/refs/heads/x.lock'), '');
    });
    expect(setAside).toEqual(['.git/refs/heads/x.lock']);
    git(folder, 'add', '-A');
  });

  it('nor change other repositories inside of the project', async () => {
    const folder = project();
    const nested = join(folder, 'nested é');
    put(join(nested, '.gitignore'), 'made/\n');
    put(join(nested, 'inside.txt'), 'inside');
    commitAll(nested);
    put(join(nested, 'made/x.txt'), 'ignored in there');
    const inner = newFolder('part');
    put(join(inner, 'part.txt'), 'part');
    commitAll(inner);
    git(inner, 'branch', 'objects/first');
    git(folder, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', inner, 'part');
    const change = (f: string) => {
      for (const name of ['nested é', 'part']) {
        put(join(f, name, 'new.txt'), 'new');
        git(join(f, name), 'switch', '--quiet', '-c', 'other');
        git(join(f, name), 'add', '-A');
        git(join(f, name), 'commit', '--quiet', '-m', 'in there');
      }
      // A branch can have the name of a store.
      git(inner, 'branch', 'objects/x');
      git(join(f, 'part'), 'fetch', '--quiet');
    };
    const { setAside, text } = await putBack(change, folder);
    expect(setAside).toEqual(
      expect.arrayContaining([
        ...['nested é/.git/HEAD', 'nested é/new.txt', '.git/modules/part/HEAD', 'part/new.txt'],
        '.git/modules/part/refs/remotes/origin/objects/x',
      ]),
    );
    expect(text).toContain('could not be read: ignored, nested é/made');
    // Also when all of it is gone, with commits that are nowhere else.
    await putBack((f) => {
      rmSync(join(f, 'nested é/.git'), { recursive: true });
    }, folder);
    git(nested, 'fsck', '--connectivity-only');
    // One that is broken is an ordinary folder, for Git too.
    mkdirSync(join(folder, 'broken/.git'), { recursive: true });
    const inBroken = await review(folder, (f) => {
      put(join(f, 'broken/ignored'), 'a file and no folder');
      put(join(f, 'broken/deep/ignored/x.txt'), 'in a folder with this name');
    });
    expect(inBroken.result).toMatchObject({
      ...{ outcome: 'done', setAside: ['broken/ignored'], stays: ['broken/deep/ignored/'] },
    });
  });

  it('and one that it made is kept without secrets', async () => {
    const folder = project();
    const before = truthOf(folder);
    const secrets = { DB_KEY: 'made-up-secret-1234' };
    const { setAside, kept, place } = await review(
      folder,
      (f) => {
        put(join(f, 'made é/deep/env.txt'), 'DB_KEY=made-up-secret-1234\n');
        put(join(f, 'made é/.gitignore'), 'build/\n');
        commitAll(join(f, 'made é'));
        // Its own rules do not decide what stays here.
        put(join(f, 'made é/build/x.txt'), 'built');
        writeFileSync(join(f, 'env.txt'), '\ufeffDB_KEY=made-up-secret-1234\r\n', 'utf16le');
        // Two names that are the same without the secret.
        put(join(f, 'made-up-secret-1234.txt'), 'one');
        put(join(f, '[secret DB_KEY].txt'), 'other');
      },
      { secrets },
    );
    expect(truthOf(folder)).toEqual(before);
    expect(setAside).toEqual(
      expect.arrayContaining([
        ...['made é/deep/env.txt', 'made é/build/x.txt', '[secret DB_KEY].txt'],
      ]),
    );
    expect(kept('made é/deep/env.txt')).toBe('DB_KEY=[secret DB_KEY]\n');
    const aside = join(place, '001-review-set-aside-1');
    expect(git(join(aside, 'made é'), 'log', '--format=%s').trim()).toBe('start');
    const wide = readFileSync(join(aside, 'env.txt'), 'utf16le');
    expect(wide).toBe('\ufeffDB_KEY=[secret DB_KEY]\r\n');
    const both = [kept('[secret DB_KEY].txt'), kept('again-2/[secret DB_KEY].txt')];
    expect(both.sort()).toEqual(['one', 'other']);
    for (const [name, text] of truthOf(place)) expect(name + text).not.toContain('made-up-secret');
  });

  it('and the commits of a person can still be found when a branch was put back', async () => {
    const folder = project();
    const { kept, place } = await putBack((f) => {
      put(join(f, 'x.txt'), 'only in this commit');
      commitAll(f);
    }, folder);
    const made = kept('of-git/refs/heads/main').trim();
    expect(() => git(folder, 'show', `${made}:x.txt`)).toThrow();
    const env = {
      ...process.env,
      GIT_ALTERNATE_OBJECT_DIRECTORIES: join(place, '001-review-set-aside-1/of-git/objects'),
    };
    const args = ['show', `${made}:x.txt`];
    expect(execFileSync('git', args, { cwd: folder, env, encoding: 'utf8' })).toBe(
      'only in this commit',
    );
  });
});
