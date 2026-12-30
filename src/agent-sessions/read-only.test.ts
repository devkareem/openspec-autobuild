// What random sessions do is in read-only.random.test.ts. Here are the words for the person, and what is
// worth a name.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  symlinkSync,
  truncateSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve, toNamespacedPath } from 'node:path';
import { describe, expect, it } from 'vitest';
import { soon, TestClock } from '../../test/clock.js';
import { commitAll, git, newFolder, photograph as filesOf, put } from '../../test/helpers.js';
import { acting, elsewhere, isThere, review, truthOf } from '../../test/reviewer.js';
import { stillRunning } from '../../test/running.js';
import {
  scriptedAdapter,
  writeScript,
  type ScriptedCall,
} from '../../test/scripted-agent/index.js';
import { give } from '../../test/scripted-agent/play.js';
import { createAgent } from './adapter.js';
import { Run } from './run.js';

const windows = process.platform === 'win32';
const linux = process.platform === 'linux';

/** A project with work that is staged, not staged, new, and ignored, and with other branches. */
function project(): string {
  const folder = newFolder("It's (é) 計画");
  put(join(folder, '.gitignore'), 'ignored/\n');
  put(join(folder, '.gitattributes'), '* text=auto\n');
  put(join(folder, 'src/one.txt'), 'one\n');
  put(join(folder, 'src/deep/two.txt'), 'two\r\nwith the ends of Windows\r\n');
  put(join(folder, 'both.txt'), 'one end\nanother\r\n');
  commitAll(folder);
  git(folder, 'switch', '--quiet', '-c', 'draft');
  put(join(folder, 'b.txt'), 'b\n');
  commitAll(folder);
  git(folder, 'switch', '--quiet', 'main');
  put(join(folder, 'c.txt'), 'c\n');
  commitAll(folder);
  put(join(folder, 'staged.txt'), 'staged\n');
  git(folder, 'add', 'staged.txt');
  put(join(folder, 'staged.txt'), 'staged, and changed again\r\n');
  put(
    join(folder, 'new and "odd" é.txt'.replaceAll('"', windows ? "'" : '"')),
    Buffer.from([0, 255, 10, 13]).toString('latin1'),
  );
  put(join(folder, 'ignored/file.txt'), 'ignored\n');
  return folder;
}

/** Some of these end with an error on purpose, such as a merge that stops. */
const tryGit = (folder: string, ...args: string[]) => {
  const who = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com'];
  spawnSync('git', [...who, ...args], { cwd: folder });
};

/** Lets a session change something, and makes sure that everything is as before. */
async function putBack(change: (folder: string) => void, folder = project()) {
  const before = truthOf(folder);
  const all = await review(folder, change);
  expect(truthOf(folder)).toEqual(before);
  return all;
}

describe('Read-only sessions cannot edit', () => {
  it('A reviewer edits a file anyway', async () => {
    const folder = project();
    const before = truthOf(folder);
    const script = newFolder('script');
    const calls: ScriptedCall[] = [
      [
        { say: 'I only look.' },
        {
          write: {
            'key.txt': 'made-up-key\n',
            'src/one.txt': 'changed\n',
            'src/deep/two.txt': null,
            'made/up.txt': 'new\n',
          },
        },
        { end: { text: 'All is well.', cost: 1 } },
      ],
      [{ end: { text: 'All is well.', cost: 1 } }],
    ];
    writeScript(script, calls);
    const place = newFolder('run');
    const run = new Run({
      ...{ agent: createAgent(scriptedAdapter(script)), folder: place },
      secrets: { KEY: 'made-up-key' },
    });
    const step = { purpose: 'review add-greeting', prompt: 'Review it.', folder, readOnly: true };
    const setAside = ['key.txt', 'made/up.txt', 'src/deep/two.txt', 'src/one.txt'];
    expect(await run.step(step)).toMatchObject({ outcome: 'done', setAside });

    expect(truthOf(folder)).toEqual(before);
    const kept = join(place, '001-review-add-greeting-set-aside-1');
    expect(readFileSync(join(kept, 'src/one.txt'), 'utf8')).toBe('changed\n');
    expect(readFileSync(join(kept, 'made/up.txt'), 'utf8')).toBe('new\n');
    expect(readFileSync(join(kept, 'key.txt'), 'utf8')).toBe('[secret KEY]\n');
    expect(readFileSync(join(place, 'sessions.txt'), 'utf8')).toMatch(
      /It may only read, and changed: .*src\/one\.txt.*This was put back\. Its versions are in 001-review-add-greeting-set-aside-1/,
    );
    // One that kept to it leaves nothing behind.
    expect(await run.step({ ...step, purpose: 'review again' })).toMatchObject({ setAside: [] });
    expect(run.record.sessions[1]?.setAside).toBeUndefined();
  });

  it('nor when the session broke afterward', async () => {
    const folder = project();
    const before = truthOf(folder);
    const script = newFolder('script');
    const wrong: ScriptedCall = [{ write: { 'src/one.txt': 'changed\n' } }];
    writeScript(script, [[...wrong, { end: { failure: 'no money', reason: 'No credit.' } }]]);
    const run = new Run({ agent: createAgent(scriptedAdapter(script)), folder: newFolder('run') });
    expect(
      await run.step({ purpose: 'review', prompt: 'x', folder, readOnly: true }),
    ).toMatchObject({ outcome: 'paused', setAside: ['src/one.txt'] });
    expect(truthOf(folder)).toEqual(before);
  });

  it('and a session that did nothing leaves every file untouched, also its times and those of Git', async () => {
    const folder = project();
    const before = filesOf(folder);
    const { result, text } = await review(folder, () => undefined);
    expect(result).toMatchObject({ setAside: [], stays: [] });
    expect(filesOf(folder)).toEqual(before);
    expect(text).toMatch(/Nobody looked for changes in these folders, .*: ignored\n/);
  });

  it.each<[string, (folder: string) => void, string[]]>([
    [
      'a commit',
      (f) => {
        put(join(f, 'x.txt'), 'x');
        commitAll(f);
      },
      ['.git/refs/heads/main', '.git/index', 'x.txt'],
    ],
    [
      'another branch',
      (f) => git(f, 'switch', '--quiet', '-c', 'other'),
      ['.git/refs/heads/other', '.git/HEAD'],
    ],
    ['a tag', (f) => git(f, 'tag', 'v1'), ['.git/refs/tags/v1']],
    ['staging', (f) => git(f, 'add', '-A'), ['.git/index']],
    ['a stash', (f) => git(f, 'stash', '--include-untracked'), ['.git/refs/stash', 'staged.txt']],
    ['a reset', (f) => git(f, 'reset', '--quiet', '--hard'), ['staged.txt', '.git/index']],
    [
      'a new rule that hides new files',
      (f) => {
        put(join(f, '.gitignore'), 'ignored/\nhidden/\n');
        put(join(f, 'hidden/x.txt'), 'x');
        put(join(f, 'other/.gitignore'), '*\n');
        put(join(f, 'other/y.txt'), 'y');
      },
      ['.gitignore', 'hidden/x.txt', 'other/.gitignore', 'other/y.txt'],
    ],
    [
      'a folder in the place of a file',
      (f) => {
        rmSync(join(f, 'both.txt'));
        put(join(f, 'both.txt/ignored/inside.txt'), 'x');
      },
      ['both.txt/ignored/inside.txt'],
    ],
    [
      'a file in the place of a folder',
      (f) => {
        rmSync(join(f, 'src/deep'), { recursive: true });
        put(join(f, 'src/deep'), 'x');
      },
      ['src/deep/two.txt'],
    ],
    [
      'another name',
      (f) => {
        renameSync(join(f, 'both.txt'), join(f, 'Both.txt'));
        renameSync(join(f, 'src'), join(f, 'Src'));
      },
      ['Both.txt', 'Src/one.txt', 'both.txt', 'src/one.txt'],
    ],
    [
      'only the ends of lines',
      (f) => {
        put(join(f, 'both.txt'), 'one end\nanother\n');
      },
      ['both.txt'],
    ],
    [
      'an empty folder',
      (f) => {
        mkdirSync(join(f, 'new/empty/folder'), { recursive: true });
      },
      ['new/empty/folder/'],
    ],
  ])('also when it is %s', async (_, change, names) => {
    const { setAside } = await putBack(change);
    expect(setAside).toEqual(expect.arrayContaining(names));
  });

  it('nor add folders to a place that is ignored without a word', async () => {
    const folder = project();
    put(join(folder, '.gitignore'), 'ignored/\n*.env\n*.tmp\n');
    put(join(folder, 'local.env'), 'KEY=before\n');
    put(join(folder, 'old.tmp'), 'old\n');
    mkdirSync(join(folder, 'was/empty'), { recursive: true });
    const { result, text, place } = await review(folder, (f) => {
      put(join(f, 'local.env'), 'KEY=after\n');
      put(join(f, 'new.tmp'), 'new\n');
      put(join(f, 'ignored/x.txt'), 'nobody sees this');
      put(join(f, 'src/ignored/x.js'), 'x');
      rmdirSync(join(f, 'was/empty'));
    });
    expect(result).toMatchObject({
      ...{ setAside: ['was/empty/'], stays: ['local.env', 'new.tmp', 'src/ignored/'] },
    });
    expect(isThere(folder, 'was/empty')).toBe(true);
    expect(text).toContain(
      'This changed too and stays as it is, because Git ignores it: local.env, new.tmp, src/ignored/',
    );
    expect(text).toMatch(
      /Nobody looked for changes in these folders, because Git ignores them or a link leads there: ignored, src\/ignored\n/,
    );
    // Such files can hold keys, so their content is not copied to another place.
    expect(readFileSync(join(folder, 'local.env'), 'utf8')).toBe('KEY=after\n');
    expect([...truthOf(place).values()].join('\n')).not.toContain('KEY=');
  });

  it('nor touch what was ignored before, whatever happens to the rules', async () => {
    const folder = project();
    put(join(folder, '.gitignore'), 'ignored/\ndist/\nlogs/\n');
    put(join(folder, 'src/ignored/mine.txt'), 'mine');
    // An empty one counts too.
    mkdirSync(join(folder, 'dist'));
    // The rule is only for folders with this name.
    put(join(folder, 'src/logs'), 'a file');
    const { setAside, result } = await review(folder, (f) => {
      put(join(f, 'src/.gitignore'), '!ignored/\n');
      put(join(f, '.git/info/exclude'), '!ignored/\n');
      put(join(f, 'dist/made.js'), 'built');
      mkdirSync(join(f, 'logs'));
      put(join(f, 'made/ignored/x.txt'), 'x');
      rmSync(join(f, 'src/logs'));
      mkdirSync(join(f, 'src/logs/empty'), { recursive: true });
    });
    expect(setAside).toEqual(['.git/info/exclude', 'src/.gitignore', 'src/logs/empty/']);
    expect(readFileSync(join(folder, 'src/logs'), 'utf8')).toBe('a file');
    expect(result.stays).toEqual(['logs/', 'made/ignored/']);
    expect(isThere(folder, 'src/ignored/mine.txt', 'dist/made.js', 'made/ignored/x.txt')).toBe(
      true,
    );
  });

  it('nor touch anything behind a link, although Git on Windows looks through it', async () => {
    const other = elsewhere();
    for (const name of ['1.txt', '2.txt', 'sub/3.txt']) put(join(other, name), name);
    const before = truthOf(other);
    const link = (name: string) => (folder: string) => {
      mkdirSync(join(folder, name, '..'), { recursive: true });
      symlinkSync(other, join(folder, name), 'junction');
    };
    const first = await putBack(link('shared'));
    expect(first.setAside).toEqual(['shared']);
    expect(resolve(first.kept('shared'))).toBe(other);
    // As "npm install" does it for a package from a folder next to the project.
    expect((await putBack(link('node_modules/my-lib'))).setAside).toEqual(['node_modules/my-lib']);
    // Also when the link stands in the place of a folder, so that the files of before seem to be gone.
    const inPlace = await putBack((folder) => {
      rmSync(join(folder, 'src'), { recursive: true });
      link('src')(folder);
    });
    expect(inPlace.setAside).toEqual(expect.arrayContaining(['src/one.txt', 'src/deep/two.txt']));
    // One that was there before stays, and the record says that nobody looked behind it.
    const folder = project();
    link('mine')(folder);
    expect((await putBack(() => undefined, folder)).text).toMatch(
      /Nobody looked .*: ignored, mine/,
    );
    expect(truthOf(other)).toEqual(before);
  });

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

  it('nor clean up what a person could still need', async () => {
    const folder = project();
    git(folder, 'branch', 'mine');
    put(join(folder, 'x.txt'), 'only in this commit\n');
    git(folder, 'add', 'x.txt');
    git(folder, 'commit', '--quiet', '-m', 'work');
    // An ordinary clean up moves everything to another place, and nothing gets lost.
    await putBack((f) => git(f, 'gc', '--quiet'), folder);
    git(folder, 'fsck', '--connectivity-only');
    // This one removes the last commit for good, so nobody may say that all is as before.
    const place = join(newFolder('run'), 'sessions');
    const destroy = (f: string) => {
      git(f, 'reset', '--quiet', '--hard', 'mine');
      git(f, 'reflog', 'expire', '--expire=now', '--all');
      git(f, 'gc', '--quiet', '--prune=now');
    };
    await expect(review(folder, destroy, { folder: place })).rejects.toMatchObject({
      name: 'Problem',
      message: expect.stringContaining('has removed something from the repository') as string,
      next: expect.stringMatching(/backup.*delete .*before\.json/) as string,
    });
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
    expect(text).toContain('a link leads there: ignored, nested é/made');
    // Also when all of it is gone, with commits that are nowhere else.
    await putBack((f) => {
      rmSync(join(f, 'nested é/.git'), { recursive: true });
    }, folder);
    git(nested, 'fsck', '--connectivity-only');
    // One that is broken must not answer with what the outer one ignores.
    mkdirSync(join(folder, 'broken/.git'), { recursive: true });
    const inBroken = (f: string) => {
      put(join(f, 'broken/ignored'), 'a file and no folder');
    };
    expect((await putBack(inBroken, folder)).setAside).toEqual(['broken/ignored']);
  });

  it('and one that it made is kept without secrets', async () => {
    const folder = project();
    const before = truthOf(folder);
    const secrets = { DB_KEY: 'made-up-secret-1234' };
    const { setAside, kept, place } = await review(
      folder,
      (f) => {
        put(join(f, 'made é/deep/env.txt'), 'DB_KEY=made-up-secret-1234\n');
        commitAll(join(f, 'made é'));
        writeFileSync(join(f, 'env.txt'), '\ufeffDB_KEY=made-up-secret-1234\r\n', 'utf16le');
        // Two names that are the same without the secret.
        put(join(f, 'made-up-secret-1234.txt'), 'one');
        put(join(f, '[secret DB_KEY].txt'), 'other');
      },
      { secrets },
    );
    expect(truthOf(folder)).toEqual(before);
    expect(setAside).toEqual(
      expect.arrayContaining(['made é/deep/env.txt', '[secret DB_KEY].txt']),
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
    let made = '';
    const { kept } = await putBack((folder) => {
      put(join(folder, 'x.txt'), 'x');
      commitAll(folder);
      made = git(folder, 'rev-parse', 'HEAD').trim();
    });
    expect(kept('of-git/refs/heads/main').trim()).toBe(made);
  });

  it('nor use names that Git does not show', async () => {
    const folder = project();
    const { setAside } = await putBack((f) => {
      if (windows) {
        const parts = Array.from({ length: 4 }, () => 'l'.repeat(90));
        const deep = toNamespacedPath(join(f, ...parts));
        mkdirSync(deep, { recursive: true });
        writeFileSync(join(deep, 'x.txt'), 'x');
      } else if (linux)
        writeFileSync(Buffer.concat([Buffer.from(`${f}/caf`), Buffer.from([0xe9])]), 'x');
      else put(join(f, 'x'), 'x');
    }, folder);
    expect(setAside).toHaveLength(1);
  });

  it.skipIf(windows)('nor the rights of files and folders, also of closed ones', async () => {
    const folder = project();
    put(join(folder, 'my.key'), 'made up\n');
    chmodSync(join(folder, 'my.key'), 0o600);
    put(join(folder, 'locked/x.txt'), 'x');
    chmodSync(join(folder, 'locked'), 0o555);
    const place = join(newFolder('run'), 'sessions');
    let isPrivate = false;
    const before = truthOf(folder);
    const { setAside } = await review(
      folder,
      (f) => {
        writeFileSync(join(f, 'my.key'), 'made up\nand more\n');
        chmodSync(join(f, 'both.txt'), 0o000);
        put(join(f, 'closed/x.txt'), 'x');
        writeFileSync(join(f, 'locked/x.txt'), 'changed');
        // What is kept until the comparison can be private too.
        isPrivate = (statSync(join(place, 'before.content')).mode & 0o077) === 0;
        for (const name of ['closed', 'src/deep', 'src']) chmodSync(join(f, name), 0o000);
      },
      { folder: place },
    );
    expect(truthOf(folder)).toEqual(before);
    expect(isPrivate).toBe(true);
    expect(setAside).toEqual(['both.txt', 'closed/x.txt', 'locked/x.txt', 'my.key', 'src/deep/']);
    // What was private is private in the other place too.
    const kept = join(place, '001-review-set-aside-1/my.key');
    expect(statSync(kept).mode & 0o077).toBe(0);
    // So that the tests can remove it.
    chmodSync(join(folder, 'locked'), 0o755);
  });

  it.skipIf(!linux)('nor add something that is no file', async () => {
    const folder = project();
    const { setAside } = await putBack((f) => execFileSync('mkfifo', [join(f, 'pipe')]), folder);
    expect(setAside).toEqual(['pipe']);
    // Only its own program could make one again, so that is only told.
    execFileSync('mkfifo', [join(folder, 'mine')]);
    const { result } = await review(folder, (f) => {
      rmSync(join(f, 'mine'));
    });
    expect(result).toMatchObject({ setAside: [], stays: ['mine'] });
  });

  it('also what a program of the session would change after its end', async () => {
    const folder = project();
    const before = truthOf(folder);
    const script = newFolder('script');
    writeScript(script, [
      [{ start: 'watcher', writes: 'src/one.txt' }, { end: { text: 'All is well.', cost: 1 } }],
    ]);
    const run = new Run({ agent: createAgent(scriptedAdapter(script)), folder: newFolder('run') });
    const step = { purpose: 'review', prompt: 'x', folder, readOnly: true };
    expect(await run.step(step)).toMatchObject({ outcome: 'done', setAside: [] });
    // It was stopped before the comparison, so nothing can come later.
    expect(await stillRunning(script, 'watcher')).toBe(false);
    give(script, 'watcher may write');
    expect(truthOf(folder)).toEqual(before);
    expect(run.record.sessions[0]?.parts[0]?.left).toHaveLength(1);
  });

  it.skipIf(windows).each(['ends with a space ', 'has\na line break', ' "both" \n'])(
    'in a folder with a name that only other systems than Windows allow: %j',
    async (name) => {
      const folder = newFolder(name);
      put(join(folder, 'a.txt'), 'as it was\n');
      commitAll(folder);
      const { setAside } = await putBack((f) => {
        put(join(f, 'a.txt'), 'changed\n');
        git(f, 'add', 'a.txt');
      }, folder);
      expect(setAside).toEqual(['.git/index', 'a.txt']);
    },
  );

  it('in a repository without a commit, and from a folder inside of the project', async () => {
    const empty = newFolder('empty');
    execFileSync('git', ['init', '--quiet'], { cwd: empty });
    const stage = (f: string) => {
      put(join(f, 'x.txt'), 'x');
      git(f, 'add', 'x.txt');
    };
    expect((await putBack(stage, empty)).setAside).toEqual(['.git/index', 'x.txt']);
    const folder = project();
    const before = truthOf(folder);
    const { setAside } = await review(join(folder, 'src'), (f) => {
      put(join(f, '../c.txt'), 'changed');
    });
    expect(setAside).toEqual(['c.txt']);
    expect(truthOf(folder)).toEqual(before);
  });

  it('and never writes something that it did not keep completely', async () => {
    const folder = project();
    const place = join(newFolder('run'), 'sessions');
    const change = (f: string) => {
      put(join(f, 'src/one.txt'), 'changed\n');
      truncateSync(join(place, 'before.content'), 3);
    };
    await expect(review(folder, change, { folder: place })).rejects.toMatchObject({
      message: expect.stringMatching(
        /could not be put back: src\/one\.txt\..* not complete/,
      ) as string,
    });
    // What the session wrote is better than half of what was there before.
    expect(readFileSync(join(folder, 'src/one.txt'), 'utf8')).toBe('changed\n');
  });

  it.skipIf(windows)('a file that nobody can read only stops it when Git needs it', async () => {
    const folder = project();
    put(join(folder, '.gitignore'), 'ignored/\n*.db\n');
    put(join(folder, 'one.db'), 'one');
    put(join(folder, 'two.db'), 'two');
    chmodSync(join(folder, 'one.db'), 0);
    const { result } = await review(folder, (f) => {
      put(join(f, 'two.db'), 'changed');
    });
    expect(result).toMatchObject({ setAside: [], stays: ['two.db'] });
    chmodSync(join(folder, 'src/one.txt'), 0);
    await expect(review(folder, () => undefined)).rejects.toThrow('Nobody can tell the state of');
    // It is closed as before.
    expect(statSync(join(folder, 'src/one.txt')).mode & 0o777).toBe(0);
  });

  describe('and does not start where nobody could tell', () => {
    const refused = (folder: string, settings = {}) =>
      expect(
        review(
          folder,
          () => {
            put(join(folder, 'x'), 'x');
          },
          settings,
        ),
      ).rejects;

    it('because there is no repository, or Git does not trust it', async () => {
      const folder = newFolder();
      await refused(folder).toThrow('is not in a Git repository');
      expect(existsSync(join(folder, 'x'))).toBe(false);
      put(join(folder, '.git'), 'gitdir: nowhere\n');
      await refused(folder).toMatchObject({
        name: 'Problem',
        message: expect.stringMatching(/Nobody can tell the state of .*nowhere/s) as string,
        next: expect.stringContaining('git status') as string,
      });
    });

    it('because others use the same repository', async () => {
      const main = project();
      const second = join(newFolder('second'), 'tree');
      git(main, 'worktree', 'add', '--quiet', second);
      for (const folder of [main, second])
        await refused(folder).toMatchObject({
          message: expect.stringContaining('shares its Git repository') as string,
          next: expect.stringContaining('git clone') as string,
        });
      // The advice helps.
      rmSync(second, { recursive: true });
      git(main, 'worktree', 'prune');
      expect(
        (
          await putBack((f) => {
            rmSync(join(f, 'c.txt'));
          }, main)
        ).setAside,
      ).toEqual(['c.txt']);
    });

    it('because the record would be in the project, also through a link', async () => {
      const folder = project();
      const link = join(newFolder('links'), 'link');
      symlinkSync(folder, link, 'junction');
      const text = 'is inside of the project';
      await refused(folder, { folder: join(folder, 'ignored/run') }).toThrow(text);
      await refused(folder, { folder: join(link, 'run') }).toThrow(text);
      expect(isThere(folder, 'run/sessions.json') || isThere(folder, 'x')).toBe(false);
    });

    it('because what an interrupted session left cannot be read', async () => {
      const folder = project();
      const place = join(newFolder('run'), 'sessions');
      const hangs = acting(async (f) => {
        put(join(f, 'x.txt'), 'x');
        await new Promise(() => undefined);
      });
      const step = { purpose: 'review', prompt: 'x', folder, readOnly: true };
      void new Run({ agent: hangs, folder: place, clock: new TestClock() }).step(step);
      while (!isThere(folder, 'x.txt')) await soon();
      rmSync(join(place, 'running.json'));
      writeFileSync(join(place, 'before.json'), '{"half":');
      await expect(new Run({ agent: hangs, folder: place }).step(step)).rejects.toMatchObject({
        message: expect.stringMatching(/before\.json cannot be read/) as string,
      });
    });
  });
});
