import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { stillRunning } from '../../test/running.js';
import { commitAll, git, newFolder, photograph as filesOf, put } from '../../test/helpers.js';
import {
  scriptedAdapter,
  writeScript,
  type ScriptedCall,
} from '../../test/scripted-agent/index.js';
import { give } from '../../test/scripted-agent/play.js';
import { createAgent } from './adapter.js';
import { photograph, putBack } from './read-only.js';
import { Run } from './run.js';
import { Secrets } from './secrets.js';

const windows = process.platform === 'win32';

/** A project with work that is staged, not staged, new, and ignored. */
function project(): string {
  const folder = newFolder("It's (é) 計画");
  put(join(folder, '.gitignore'), 'ignored/\n');
  put(join(folder, '.gitattributes'), '* text=auto\n');
  put(join(folder, 'src/one.txt'), 'one\n');
  put(join(folder, 'src/deep/two.txt'), 'two\r\nwith the ends of Windows\r\n');
  put(join(folder, 'both.txt'), 'one end\nanother\r\n');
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

/** The content of all files, without the inner matters of Git. */
const contentOf = (folder: string) =>
  Object.fromEntries(
    Object.entries(filesOf(folder))
      .filter(
        ([path]) => !path.includes('.git/') && !path.includes('.git\\') && !path.endsWith('.git'),
      )
      .map(([path, about]) => [
        path,
        `${about.split(' ')[0] ?? ''} ${about.split(' ').at(-1) ?? ''}`,
      ]),
  );
const stateOf = (folder: string) => ({
  files: contentOf(folder),
  status: git(folder, 'status', '--porcelain=v2', '--branch'),
  names: git(folder, 'for-each-ref'),
  staged: git(folder, 'diff', '--cached'),
});

async function afterwards(change: (folder: string) => void) {
  const folder = project();
  const aside = join(newFolder('aside'), 'kept');
  const before = stateOf(folder);
  const photo = await photograph(join(folder, 'src'));
  change(folder);
  const { putBack: changed, stays } = await putBack(photo, aside);
  expect(stateOf(folder)).toEqual(before);
  return {
    ...{ changed: changed.sort(), stays },
    kept: (name: string) => readFileSync(join(aside, name), 'utf8'),
    aside,
  };
}

describe('Read-only sessions cannot edit', () => {
  it('A reviewer edits a file anyway', async () => {
    const folder = project();
    const before = stateOf(folder);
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
    const result = await run.step(step);
    expect({ ...result, setAside: result.setAside.sort() }).toMatchObject({
      outcome: 'done',
      setAside,
    });

    expect(stateOf(folder)).toEqual(before);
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
    const before = stateOf(folder);
    const script = newFolder('script');
    const wrong: ScriptedCall = [{ write: { 'src/one.txt': 'changed\n' } }];
    writeScript(script, [[...wrong, { end: { failure: 'no money', reason: 'No credit.' } }]]);
    const run = new Run({ agent: createAgent(scriptedAdapter(script)), folder: newFolder('run') });
    expect(
      await run.step({ purpose: 'review', prompt: 'x', folder, readOnly: true }),
    ).toMatchObject({ outcome: 'paused', setAside: ['src/one.txt'] });
    expect(stateOf(folder)).toEqual(before);
  });

  it('and a session that did nothing leaves every file untouched, also its times', async () => {
    const folder = project();
    const photo = await photograph(folder);
    const files = () => Object.entries(filesOf(folder)).filter(([path]) => !path.includes('.git'));
    const before = files();
    expect(await putBack(photo, newFolder('aside'))).toEqual({
      ...{ putBack: [], stays: [], notLookedInto: ['ignored'] },
    });
    expect(files()).toEqual(before);
  });

  it.each<[string, (folder: string) => void, string[]]>([
    [
      'a commit',
      (f) => {
        put(join(f, 'x.txt'), 'x');
        commitAll(f);
      },
      ['refs/heads/main', 'what is staged', 'x.txt'],
    ],
    [
      'another branch',
      (f) => git(f, 'switch', '--quiet', '-c', 'other'),
      ['refs/heads/other', 'the checked out branch'],
    ],
    [
      'a branch and a tag',
      (f) => {
        git(f, 'branch', 'other');
        git(f, 'tag', 'v1');
      },
      ['refs/heads/other', 'refs/tags/v1'],
    ],
    ['staging', (f) => git(f, 'add', '-A'), ['what is staged']],
    [
      'a stash',
      (f) => git(f, 'stash', '--include-untracked'),
      [
        "new and 'odd' é.txt".replaceAll("'", windows ? "'" : '"'),
        'the stashes',
        'staged.txt',
        'what is staged',
      ],
    ],
    ['a reset', (f) => git(f, 'reset', '--quiet', '--hard'), ['staged.txt', 'what is staged']],
    [
      'a new rule that hides new files',
      (f) => {
        put(join(f, '.gitignore'), 'ignored/\nhidden/\n');
        put(join(f, 'hidden/x.txt'), 'x');
      },
      ['.gitignore', 'hidden/x.txt'],
    ],
    [
      'a folder in the place of a file',
      (f) => {
        rmSync(join(f, 'both.txt'));
        put(join(f, 'both.txt/inside.txt'), 'x');
      },
      ['both.txt', 'both.txt/inside.txt'],
    ],
    [
      'a file in the place of a folder',
      (f) => {
        rmSync(join(f, 'src/deep'), { recursive: true });
        put(join(f, 'src/deep'), 'x');
      },
      ['src/deep', 'src/deep/two.txt'],
    ],
    [
      'another name',
      (f) => {
        renameSync(join(f, 'both.txt'), join(f, 'c.txt'));
      },
      ['both.txt', 'c.txt'],
    ],
    [
      'only the ends of lines',
      (f) => {
        put(join(f, 'both.txt'), 'one end\nanother\n');
      },
      ['both.txt'],
    ],
  ])('also when it is %s', async (_, change, names) => {
    expect((await afterwards(change)).changed).toEqual(names.sort());
  });

  it.skipIf(windows)(
    'also when it is a link or the mark of a program, which only exist outside of Windows',
    async () => {
      const elsewhere = newFolder('elsewhere');
      put(join(elsewhere, 'mine.txt'), 'mine\n');
      const { changed, kept } = await afterwards((folder) => {
        chmodSync(join(folder, 'src/one.txt'), 0o755);
        symlinkSync(join(elsewhere, 'mine.txt'), join(folder, 'link'));
        rmSync(join(folder, 'src/deep'), { recursive: true });
        symlinkSync(elsewhere, join(folder, 'src/deep'));
      });
      expect(changed).toEqual(['link', 'src/deep', 'src/deep/two.txt', 'src/one.txt']);
      // The link is gone, and what it showed to is untouched.
      expect(kept('link')).toBe(join(elsewhere, 'mine.txt'));
      expect(readFileSync(join(elsewhere, 'mine.txt'), 'utf8')).toBe('mine\n');
    },
  );

  it.each<[string, (folder: string) => void]>([
    ['all are dropped', (f) => git(f, 'stash', 'clear')],
    ['only an older one is dropped', (f) => git(f, 'stash', 'drop', '--quiet', 'stash@{1}')],
    ['the newest one is dropped', (f) => git(f, 'stash', 'drop', '--quiet')],
    [
      'a new one is made',
      (f) => {
        put(join(f, 'both.txt'), 'for a stash\n');
        git(f, 'stash', 'push', '--quiet', '-m', 'mine');
        put(join(f, 'both.txt'), 'one end\nanother\r\n');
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
    put(join(folder, 'both.txt'), 'one end\nanother\r\n');
    // With their times, which only the list of stashes itself has.
    const stashes = () => git(folder, 'stash', 'list', '--date=raw', '--format=%H %gn %ge %gd %gs');
    const before = stashes();
    const photo = await photograph(folder);
    change(folder);
    expect(stashes()).not.toBe(before);
    const { putBack: changed } = await putBack(photo, newFolder('aside'));
    expect(changed).toEqual(['the stashes']);
    expect(stashes()).toBe(before);
    expect(git(folder, 'show', 'stash@{1}:both.txt')).toBe('second "one" é');
  });

  it('nor the settings and hooks of Git', async () => {
    const folder = project();
    const hook = join(folder, '.git/hooks/pre-commit');
    put(hook, '#!/bin/sh\nexit 0\n');
    put(join(folder, '.git/hooks/old'), 'old\n');
    const inner = () =>
      Object.entries(filesOf(join(folder, '.git')))
        .filter(([path]) => /config|hooks|exclude/.test(path) && !path.endsWith('hooks'))
        .map(([path, about]) => [path, about.split(' ').at(-1)]);
    const before = inner();
    const aside = newFolder('aside');
    const photo = await photograph(folder);
    git(folder, 'config', 'core.hooksPath', 'elsewhere');
    put(hook, '#!/bin/sh\necho changed\n');
    put(join(folder, '.git/hooks/pre-push'), 'new\n');
    rmSync(join(folder, '.git/hooks/old'));
    // This would hide a new file from everybody who only asks Git.
    put(join(folder, '.git/info/exclude'), 'secretly.txt\n');
    put(join(folder, 'secretly.txt'), 'new\n');
    const { putBack: changed } = await putBack(photo, aside);
    expect(changed.sort()).toEqual([
      ...['.git/config', '.git/hooks/old', '.git/hooks/pre-commit', '.git/hooks/pre-push'],
      ...['.git/info/exclude', 'secretly.txt'],
    ]);
    expect(inner()).toEqual(before);
    expect(existsSync(join(folder, 'secretly.txt'))).toBe(false);
    expect(readFileSync(join(aside, 'of-git/config'), 'utf8')).toContain('hooksPath = elsewhere');
  });

  it('also when the settings make the repository unusable', async () => {
    const folder = project();
    const photo = await photograph(folder);
    const before = stateOf(folder);
    put(join(folder, '.git/config'), '[core]\n\tbare = true\n[broken\n');
    put(join(folder, 'src/one.txt'), 'changed\n');
    const { putBack: changed } = await putBack(photo, newFolder('aside'));
    expect(changed.sort()).toEqual(['.git/config', 'src/one.txt']);
    expect(stateOf(folder)).toEqual(before);
  });

  it('while files that Git ignores are named, and folders in which nobody looked', async () => {
    const folder = project();
    put(join(folder, '.gitignore'), 'ignored/\n*.env\n*.tmp\n');
    put(join(folder, 'local.env'), 'KEY=before\n');
    put(join(folder, 'old.tmp'), 'old\n');
    git(folder, 'add', '.gitignore');
    git(folder, 'commit', '--quiet', '-m', 'rules');
    const script = newFolder('script');
    const write = { 'local.env': 'KEY=after\n', 'new.tmp': 'new\n', 'ignored/x.txt': 'x' };
    writeScript(script, [[{ write }, { end: { text: 'Done.', cost: 1 } }]]);
    const place = newFolder('run');
    const run = new Run({ agent: createAgent(scriptedAdapter(script)), folder: place });
    const step = { purpose: 'review', prompt: 'x', folder, readOnly: true };
    const result = await run.step(step);
    expect(result).toMatchObject({
      outcome: 'done',
      setAside: [],
      stays: ['local.env', 'new.tmp'],
    });
    const text = readFileSync(join(place, 'sessions.txt'), 'utf8');
    expect(text).toContain(
      'This changed too and stays as it is, because Git ignores it or others work on it: local.env, new.tmp',
    );
    expect(text).toMatch(/Nobody looked for changes in these folders, .*: ignored\n/);
    // Such files can hold keys, so their content is not copied to another place.
    expect(readFileSync(join(folder, 'local.env'), 'utf8')).toBe('KEY=after\n');
    const id = git(folder, 'hash-object', '--no-filters', 'local.env').trim();
    expect(() => git(folder, 'cat-file', '-e', id)).toThrow();
  });

  it('in a second worktree, and in a repository without a commit', async () => {
    const main = project();
    const second = join(newFolder('second'), 'tree');
    git(main, 'worktree', 'add', '--quiet', second);
    const empty = newFolder('empty');
    execFileSync('git', ['init', '--quiet'], { cwd: empty });
    for (const folder of [second, empty]) {
      const photo = await photograph(folder);
      put(join(folder, 'x.txt'), 'x');
      git(folder, 'add', 'x.txt');
      const { putBack: changed } = await putBack(photo, newFolder('aside'));
      expect(changed.sort()).toEqual(['what is staged', 'x.txt']);
      expect(existsSync(join(folder, 'x.txt'))).toBe(false);
      expect(git(folder, 'status', '--porcelain')).toBe('');
    }
  });

  it('also what a program of the session would change after its end', async () => {
    const folder = project();
    const before = stateOf(folder);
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
    expect(stateOf(folder)).toEqual(before);
    expect(run.record.sessions[0]?.parts[0]?.left).toHaveLength(1);
  });

  it('nor add folders, whatever is in them', async () => {
    const folder = project();
    mkdirSync(join(folder, 'was/empty'), { recursive: true });
    const photo = await photograph(folder);
    const aside = newFolder('aside');
    // Git ignores this one, so it is only named. The others are put back.
    put(join(folder, 'src/ignored/x.js'), 'x');
    mkdirSync(join(folder, 'new/empty/folder'), { recursive: true });
    rmdirSync(join(folder, 'was/empty'));
    const nested = join(folder, 'a repository é');
    put(join(nested, 'inside.txt'), 'inside');
    commitAll(nested);
    const difference = await putBack(photo, aside);
    expect(difference.putBack.sort()).toEqual([
      ...['a repository é/', 'new/empty/folder/', 'was/', 'was/empty/'],
    ]);
    expect(difference.stays).toEqual(['src/ignored/']);
    expect(difference.notLookedInto).toEqual(['ignored', 'src/ignored']);
    expect(existsSync(join(folder, 'new'))).toBe(false);
    expect(existsSync(join(folder, 'was/empty'))).toBe(true);
    expect(existsSync(nested)).toBe(false);
    expect(git(join(aside, 'a repository é'), 'log', '--format=%s').trim()).toBe('start');
  });

  it('and a repository that it made is kept without secrets, and without what it points to', async () => {
    const folder = project();
    const elsewhere = newFolder('elsewhere');
    put(join(elsewhere, 'mine.txt'), 'mine');
    const photo = await photograph(folder);
    const nested = join(folder, 'nested é');
    put(join(nested, 'deep/env.txt'), 'DB_KEY=made-up-secret-1234\n');
    commitAll(nested);
    symlinkSync(elsewhere, join(nested, 'a link'), 'junction');
    const aside = newFolder('aside');
    const secrets = new Secrets({ DB_KEY: 'made-up-secret-1234' });
    expect((await putBack(photo, aside, secrets)).putBack).toEqual(['nested é/']);
    const kept = (name: string) => readFileSync(join(aside, 'nested é', name), 'utf8');
    expect(kept('deep/env.txt')).toBe('DB_KEY=[secret DB_KEY]\n');
    expect(resolve(kept('a link'))).toBe(elsewhere);
    expect(existsSync(nested)).toBe(false);
    expect(readFileSync(join(elsewhere, 'mine.txt'), 'utf8')).toBe('mine');
  });

  it('and says which folders are gone, where it looks at nothing else', async () => {
    const folder = project();
    put(join(folder, 'nested/inside.txt'), 'inside');
    commitAll(join(folder, 'nested'));
    // This one stands where a file was, and is no repository.
    rmSync(join(folder, 'src/one.txt'));
    put(join(folder, 'src/one.txt/inside.txt'), 'inside');
    const photo = await photograph(folder);
    for (const name of ['nested', 'ignored']) rmSync(join(folder, name), { recursive: true });
    expect(await putBack(photo, newFolder('aside'))).toEqual({
      putBack: [],
      stays: ['ignored/', 'nested/'],
      notLookedInto: ['ignored', 'nested'],
    });
  });

  it('while a person works in another worktree of the same repository', async () => {
    const folder = project();
    const other = join(newFolder('other'), 'tree');
    git(folder, 'worktree', 'add', '--quiet', '-b', 'mine', other);
    const photo = await photograph(folder);
    put(join(other, 'mine.txt'), 'mine');
    git(other, 'add', 'mine.txt');
    git(other, 'commit', '--quiet', '-m', 'my work');
    put(join(folder, 'src/one.txt'), 'changed\n');
    const { putBack: changed, stays } = await putBack(photo, newFolder('aside'));
    expect(changed).toEqual(['src/one.txt']);
    expect(stays).toEqual(['refs/heads/mine, which is checked out in another worktree']);
    expect(git(other, 'log', '-1', '--format=%s').trim()).toBe('my work');
    expect(git(other, 'status', '--porcelain')).toBe('');
  });

  it.skipIf(windows).each(['ends with a space ', 'has\na line break', ' "both" \n'])(
    'in a folder with a name that only other systems than Windows allow: %j',
    async (name) => {
      const folder = newFolder(name);
      put(join(folder, 'a.txt'), 'as it was\n');
      commitAll(folder);
      const photo = await photograph(folder);
      put(join(folder, 'a.txt'), 'changed\n');
      git(folder, 'add', 'a.txt');
      const { putBack: changed } = await putBack(photo, newFolder('aside'));
      expect(changed.sort()).toEqual(['a.txt', 'what is staged']);
      expect(git(folder, 'status', '--porcelain')).toBe('');
    },
  );

  it('and a key in a file of Windows PowerShell is not kept either', async () => {
    const folder = project();
    const photo = await photograph(folder);
    writeFileSync(join(folder, 'env.txt'), '\ufeffDB_KEY=made-up-secret-1234\r\n', 'utf16le');
    const aside = newFolder('aside');
    await putBack(photo, aside, new Secrets({ DB_KEY: 'made-up-secret-1234' }));
    const kept = readFileSync(join(aside, 'env.txt'), 'utf16le');
    expect(kept).toBe('\ufeffDB_KEY=[secret DB_KEY]\r\n');
  });

  it('and the commits of a person can still be found when a branch was put back', async () => {
    const commit = (folder: string) => git(folder, 'rev-parse', 'HEAD').trim();
    let made = '';
    const { kept } = await afterwards((folder) => {
      put(join(folder, 'x.txt'), 'x');
      commitAll(folder);
      git(folder, 'tag', 'v1');
      made = commit(folder);
    });
    expect(kept('of-git/names.txt')).toContain(`refs/heads/main: ${made}\n`);
    expect(kept('of-git/names.txt')).toContain(`refs/tags/v1: ${made}\n`);
  });

  it.skipIf(windows)('a file that nobody can read only stops it when Git needs it', async () => {
    const folder = project();
    put(join(folder, '.gitignore'), 'ignored/\n*.db\n');
    put(join(folder, 'one.db'), 'one');
    put(join(folder, 'two.db'), 'two');
    chmodSync(join(folder, 'one.db'), 0);
    const photo = await photograph(folder);
    put(join(folder, 'two.db'), 'changed');
    expect(await putBack(photo, newFolder('aside'))).toMatchObject({
      ...{ putBack: [], stays: ['two.db'] },
    });
    chmodSync(join(folder, 'src/one.txt'), 0);
    await expect(photograph(folder)).rejects.toThrow('Git cannot tell the state of');
  });

  it('and does not start where nobody could tell', async () => {
    const script = newFolder('script');
    writeScript(script, []);
    const agent = createAgent(scriptedAdapter(script));
    const step = { purpose: 'review', prompt: 'x', readOnly: true };
    const run = new Run({ agent, folder: newFolder('run') });
    await expect(run.step({ ...step, folder: newFolder() })).rejects.toThrow(
      'is not in a Git repository',
    );
    const folder = project();
    mkdirSync(join(folder, 'ignored/run'));
    const inside = new Run({ agent, folder: join(folder, 'ignored/run') });
    await expect(inside.step({ ...step, folder })).rejects.toThrow('is inside of the project');
    writeFileSync(join(folder, 'x'), '');
  });
});
