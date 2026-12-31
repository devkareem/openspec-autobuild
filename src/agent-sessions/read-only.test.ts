// What random sessions do is in read-only.random.test.ts. Here are the words for the person, and what is
// worth a name.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve, toNamespacedPath } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { soon, TestClock } from '../../test/clock.js';
import {
  asAfterACrash,
  commitAll,
  git,
  newFolder,
  photograph as filesOf,
  put,
} from '../../test/helpers.js';
import {
  acting,
  elsewhere,
  isThere,
  needsOf,
  project,
  putBack,
  review,
  truthOf,
} from '../../test/reviewer.js';
import { stillRunning } from '../../test/running.js';
import {
  scriptedAdapter,
  writeScript,
  type ScriptedCall,
} from '../../test/scripted-agent/index.js';
import { give } from '../../test/scripted-agent/play.js';
import { createAgent } from './adapter.js';
import { Run } from './run.js';
import { Contents, Folder } from './tree.js';

const windows = process.platform === 'win32';
const linux = process.platform === 'linux';

/**
 * What is held now. The tests run at the same time and share the class, so there is one stand-in for all of
 * them. With one for each, the second would take the place of the first.
 */
const holds = new Set<(folder: Folder, path: string) => void>();

beforeAll(() => {
  // eslint-disable-next-line @typescript-eslint/unbound-method -- It is called with its object below.
  const real = Folder.prototype.remove;
  vi.spyOn(Folder.prototype, 'remove').mockImplementation(function (this: Folder, path, entry) {
    for (const hold of holds) hold(this, path);
    real.call(this, path, entry);
  });
});
afterAll(() => {
  vi.restoreAllMocks();
});

/**
 * As if another program held the files of this project whose names begin like this, so that they cannot go
 * away. It returns what lets go of them.
 */
function holding(project: string, start: string, onRemove: () => void = () => undefined) {
  const own = realpathSync.native(project);
  const hold = (folder: Folder, path: string) => {
    if (!folder.at('').toString().endsWith(own)) return;
    onRemove();
    if (path.startsWith(start)) throw new Error('Somebody holds it.');
  };
  holds.add(hold);
  return () => {
    holds.delete(hold);
  };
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
    expect(text).toMatch(/Nobody could look for changes in these, .*: ignored\n/);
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
      'This changed too and stays as it is, because nobody has a copy of it, such as when Git ignores it: local.env, new.tmp, src/ignored/',
    );
    expect(text).toMatch(
      /Nobody could look for changes in these, because Git ignores the folder, .*: ignored, src\/ignored\n/,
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

  it('nor touch an ignored folder that has another case now', async () => {
    const folder = project();
    // Not every file system takes both for the same, and Git can be told that they are not.
    if (!isThere(folder, 'IGNORED')) return;
    git(folder, 'config', 'core.ignoreCase', 'false');
    const { setAside, result } = await review(folder, (f) => {
      renameSync(join(f, 'ignored'), join(f, 'Ignored'));
    });
    expect(setAside).toEqual([]);
    expect(result.stays).toEqual(['Ignored/', 'ignored/']);
    expect(isThere(folder, 'Ignored/file.txt')).toBe(true);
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
      /Nobody could look .*: ignored, mine/,
    );
    expect(truthOf(other)).toEqual(before);
  });

  it('and a new link with the name of an ignored folder stays only where Git takes it for one', async () => {
    const other = elsewhere();
    put(join(other, '1.txt'), 'one\n');
    const outside = truthOf(other);
    // Git on Windows takes a junction for a folder, also one that leads to nothing.
    for (const place of [other, join(other, 'gone')]) {
      const folder = project();
      const before = truthOf(folder);
      const link = join(folder, 'src/ignored');
      const { result } = await review(folder, () => {
        symlinkSync(place, link, 'junction');
      });
      const windows = process.platform === 'win32';
      expect(result).toMatchObject({
        ...{ outcome: 'done', setAside: windows ? [] : ['src/ignored'] },
        stays: windows ? ['src/ignored'] : [],
      });
      const after = truthOf(folder);
      expect(after.has('src/ignored')).toBe(windows);
      after.delete('src/ignored');
      expect(after).toEqual(before);
      expect(truthOf(other)).toEqual(outside);
    }
  });

  it('nor work in another folder that is in the place of the project', async () => {
    const folder = project();
    const clone = join(newFolder('clones'), 'clone');
    git(folder, 'clone', '--quiet', folder, clone);
    put(join(clone, 'mine.txt'), 'mine');
    put(join(clone, 'both.txt'), 'my work\n');
    const before = truthOf(clone);
    const { result, place } = await review(folder, (f) => {
      renameSync(f, `${f}-old`);
      symlinkSync(clone, f, 'junction');
    });
    expect(needsOf(result, place).message).toContain('another one is in its place');
    expect(truthOf(clone)).toEqual(before);
    // An ordinary folder is another one too.
    const second = project();
    const other = await review(second, (f) => {
      renameSync(f, `${f}-old`);
      mkdirSync(f);
      put(join(f, 'mine.txt'), 'mine');
    });
    expect(needsOf(other.result, other.place).message).toContain('another one is in its place');
    expect([...truthOf(second).keys()]).toEqual(['', 'mine.txt']);
  });

  it('and its answer is not lost when something of it cannot be put back at once', async () => {
    const folder = project();
    put(join(folder, '.gitignore'), 'ignored/\n*.env\n');
    put(join(folder, 'local.env'), 'before');
    const place = join(newFolder('run'), 'sessions');
    let calls = 0;
    const act = (f: string) => {
      calls++;
      put(join(f, 'held-by-somebody.txt'), 'x');
      put(join(f, '.gitignore'), 'ignored/\nmade/\n');
      put(join(f, 'ignored-later.txt'), 'x');
      put(join(f, 'local.env'), 'after');
    };
    const letGo = holding(folder, 'held-by-somebody');
    const first = await review(folder, act, { folder: place });
    letGo();
    expect(needsOf(first.result, place).message).toContain('held-by-somebody.txt');
    // Whatever comes next puts the rest back. The answer waits for whoever has asked for it.
    const run = () => new Run({ agent: acting(act), folder: place });
    await run().step({ purpose: 'build', prompt: 'x', folder });
    expect(calls).toBe(2);
    const step = { purpose: 'review', prompt: 'x', folder, readOnly: true };
    const setAside = ['.gitignore', 'held-by-somebody.txt', 'ignored-later.txt'];
    expect(await run().step(step)).toMatchObject({
      ...{ outcome: 'done', text: 'All is well.', session: 1, setAside, stays: ['local.env'] },
    });
    expect(calls).toBe(2);
    expect(await run().step(step)).toMatchObject({ outcome: 'done', session: 3 });
    expect(calls).toBe(3);
  });

  it('nor lose a link, whatever is behind it now', async () => {
    const folder = project();
    const other = elsewhere();
    put(join(other, 'file.txt'), 'x');
    const targets = { folder: other, gone: join(other, 'gone'), file: join(other, 'file.txt') };
    for (const [name, target] of Object.entries(targets))
      symlinkSync(target, join(folder, name), 'junction');
    // The kinds that Windows has. None of them can be seen from the place that it leads to.
    const kinds = () =>
      windows
        ? spawnSync('cmd', ['/d', '/c', 'dir', '/a:l'], { cwd: folder }).stdout.toString()
        : '';
    const names = Object.keys(targets);
    const before = kinds().match(/<\w+> +\w+/g) ?? [];
    expect(before).toHaveLength(windows ? 3 : 0);
    const { setAside } = await putBack((f) => {
      for (const name of names) rmSync(join(f, name));
    }, folder);
    expect(setAside).toEqual(names.sort());
    expect(kinds().match(/<\w+> +\w+/g) ?? []).toEqual(before);
  });

  it('and the content of the project does not stay in the folder of the run', async () => {
    const folder = project();
    put(join(folder, 'password.txt'), 'made-up-password');
    const place = join(newFolder('run'), 'sessions');
    const isKept = () =>
      [...truthOf(place).values()].some((text) => text.includes('made-up-password'));
    // While the session runs, it is there for the case that the program ends.
    let isThen = false;
    const look = () => {
      isThen = isKept();
    };
    expect((await review(folder, look, { folder: place })).result.outcome).toBe('done');
    expect([isThen, isKept()]).toEqual([true, false]);
    // Nor after a look that did not work, such as when another program holds a file.
    // eslint-disable-next-line @typescript-eslint/unbound-method -- It is called with its object below.
    const real = Folder.prototype.describe;
    // Other tests run at the same time, so this is only for one name.
    const spy = vi.spyOn(Folder.prototype, 'describe').mockImplementation(function (
      this: Folder,
      path,
      contents,
    ) {
      const entry = real.call(this, path, contents);
      if (path === 'password.txt')
        throw Object.assign(new Error('Somebody holds it.'), { code: 'EBUSY' });
      return entry;
    });
    const failed = await review(folder, look, { folder: join(newFolder('run'), 'sessions') });
    spy.mockRestore();
    expect(needsOf(failed.result, failed.place).message).toContain('Nobody can tell the state of');
    expect(existsSync(join(failed.place, 'before'))).toBe(false);
    // Nor when the program ended in the middle of the look. Then whatever comes next removes it.
    put(join(place, 'before/content'), 'made-up-password');
    const run = new Run({ agent: acting(() => undefined), folder: place });
    await run.step({ purpose: 'build', prompt: 'x', folder });
    expect(isKept()).toBe(false);
  });

  it('and an ignored file that nobody could read is not blamed on it', async () => {
    const folder = project();
    put(join(folder, '.gitignore'), 'ignored/\n*.env\n');
    for (const name of ['held.env', 'freed.env', 'gone.env', 'taken.env'])
      put(join(folder, name), name);
    // eslint-disable-next-line @typescript-eslint/unbound-method -- It is called with its object below.
    const real = Folder.prototype.name;
    const held = new Set(['held.env', 'freed.env', 'gone.env']);
    const spy = vi.spyOn(Folder.prototype, 'name').mockImplementation(function (
      this: Folder,
      path,
    ) {
      if (
        this.at('').includes(folder.slice(-20)) &&
        held.has(path) &&
        existsSync(join(folder, path))
      )
        return { kind: 'file', mode: 0, is: '', named: true, unread: true };
      return real.call(this, path);
    });
    const { result, text } = await review(folder, (f) => {
      held.delete('freed.env');
      held.add('taken.env');
      rmSync(join(f, 'gone.env'));
    });
    spy.mockRestore();
    // That one is gone is certain, and nobody knows anything about the others.
    expect(result).toMatchObject({ setAside: [], stays: ['gone.env'] });
    expect(text).toMatch(
      /or the file could not be read: freed\.env, held\.env, ignored, taken\.env\n/,
    );
  });

  it('nor write a file that cannot keep its name without the secret', async () => {
    const folder = project();
    const secrets = { DB_PASSWORD: 'postgres', 'A:B': 'made-up-secret' };
    const names = [
      `${'x'.repeat(238)}-postgres.txt`,
      `${'y'.repeat(240)}-postgres/a.txt`,
      'made-up-secret.txt',
    ];
    const before = truthOf(folder);
    const { result, place } = await review(
      folder,
      (f) => {
        for (const [i, name] of names.entries()) put(join(f, name), `content ${i}`);
      },
      { secrets },
    );
    expect(result).toMatchObject({ outcome: 'done' });
    expect(result.setAside).toHaveLength(3);
    expect(truthOf(folder)).toEqual(before);
    const kept = truthOf(join(place, '001-review-set-aside-1'));
    const files = [...kept].filter(([, text]) => text.startsWith('file'));
    expect(files.map(([, text]) => text.replace(/^file \d+ /, '')).sort()).toEqual(
      names.map((_, i) => `content ${i}`),
    );
    for (const [name] of kept) expect(name).not.toMatch(/postgres|made-up/);
  });

  it.skipIf(!windows)('nor leave a mark of Windows on a file that it changed', async () => {
    const folder = project();
    await review(folder, (f) => {
      spawnSync('attrib', ['+h', '+s', '+r', 'both.txt'], { cwd: f });
    });
    const marks = spawnSync('attrib', ['both.txt'], { cwd: folder }).stdout.toString();
    expect(marks.slice(0, 12).trim()).toBe('A');
  });

  it('and when another program holds a file, the next start puts the rest back and tells all', async () => {
    const folder = project();
    const before = truthOf(folder);
    const place = join(newFolder('run'), 'sessions');
    const secrets = { KEY: 'made-up-secret-1234' };
    // At each change, the list of all changes is on the disk already, because the program can end there.
    const lists: string[] = [];
    const letGo = holding(folder, 'held', () => {
      const list = join(place, 'before/changed.json');
      lists.push(existsSync(list) ? readFileSync(list, 'utf8') : 'nothing yet');
    });
    const first = await review(
      folder,
      (f) => {
        put(join(f, 'src/one.txt'), 'changed\n');
        put(join(f, 'held-made-up-secret-1234.txt'), 'x');
      },
      { folder: place, secrets },
    );
    letGo();
    const held = 'held-[secret KEY].txt';
    expect(lists.length).toBeGreaterThan(1);
    for (const list of lists) expect(list).toMatch(/held-.*src\/one\.txt/);
    expect(needsOf(first.result, place).message).toContain(
      `could not be put back: ${held}. ${held}:`,
    );
    expect(first.setAside).toEqual([held, 'src/one.txt']);
    expect(first.text).toContain(
      `It may only read, and changed: ${held}, src/one.txt. Not all of this could be put back yet. Its versions are in 001-review-set-aside-1`,
    );
    expect(first.text).not.toContain('made-up');
    expect(readFileSync(join(folder, 'src/one.txt'), 'utf8')).toBe('one\n');
    // It was tried several times and is kept once.
    expect([...truthOf(join(place, '001-review-set-aside-1')).keys()].sort()).toEqual(
      ['', held, 'src', 'src/one.txt'].sort(),
    );

    const run = new Run({ agent: acting(() => undefined), folder: place, secrets });
    const step = { purpose: 'review', prompt: 'x', folder, readOnly: true };
    expect(await run.step(step)).toMatchObject({
      outcome: 'done',
      setAside: [held, 'src/one.txt'],
    });
    expect(run.record.sessions[0]?.setAside).toEqual([
      { what: [held, 'src/one.txt'], folder: '001-review-set-aside-1' },
    ]);
    expect(truthOf(folder)).toEqual(before);

    // Or the person takes the advice and gives it up. Then the next review does not tell it as its own.
    const letGoAgain = holding(folder, 'held');
    const change = (f: string) => {
      put(join(f, 'held.txt'), 'x');
    };
    const given = new Run({ agent: acting(change), folder: place, secrets });
    const { next } = needsOf(await given.step({ ...step, purpose: 'other' }), place);
    letGoAgain();
    const [, picture = ''] =
      /delete the folder (.*before), and start the run again/.exec(next) ?? [];
    rmSync(picture, { recursive: true });
    expect(await run.step({ ...step, purpose: 'third' })).toMatchObject({
      ...{ outcome: 'done', setAside: [] },
    });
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
        // Of these, only the names are known, but their rights can be put back all the same.
        for (const name of ['ignored', '.git/objects']) chmodSync(join(f, name), 0o000);
        put(join(f, 'closed/x.txt'), 'x');
        writeFileSync(join(f, 'locked/x.txt'), 'changed');
        // What is kept until the comparison can be private too.
        isPrivate = (statSync(join(place, 'before')).mode & 0o077) === 0;
        for (const name of ['closed', 'src/deep', 'src']) chmodSync(join(f, name), 0o000);
        chmodSync(f, 0o000);
      },
      { folder: place },
    );
    expect(truthOf(folder)).toEqual(before);
    expect(isPrivate).toBe(true);
    expect(setAside).toEqual([
      './',
      '.git/objects/',
      'both.txt',
      'closed/x.txt',
      'ignored/',
      'locked/x.txt',
      'my.key',
      'src/deep/',
    ]);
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
      expect(setAside).toEqual(['.git/index', '.git/objects/', 'a.txt']);
    },
  );

  it('in a repository without a commit, and from a folder inside of the project', async () => {
    const empty = newFolder('empty');
    execFileSync('git', ['init', '--quiet'], { cwd: empty });
    const stage = (f: string) => {
      put(join(f, 'x.txt'), 'x');
      git(f, 'add', 'x.txt');
    };
    expect((await putBack(stage, empty)).setAside).toEqual([
      '.git/index',
      '.git/objects/',
      'x.txt',
    ]);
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
      truncateSync(join(place, 'before/content'), 3);
    };
    const { result } = await review(folder, change, { folder: place });
    expect(needsOf(result, place).message).toMatch(
      /could not be put back: src\/one\.txt\..* not complete/,
    );
    // What the session wrote is better than half of what was there before.
    expect(readFileSync(join(folder, 'src/one.txt'), 'utf8')).toBe('changed\n');
  });

  it.skipIf(windows)('a file that nobody can read only stops it when Git needs it', async () => {
    const folder = project();
    put(join(folder, '.gitignore'), 'ignored/\n*.db\n');
    for (const name of ['one.db', 'two.db', 'three.db', 'four.db']) put(join(folder, name), name);
    for (const name of ['one.db', 'three.db']) chmodSync(join(folder, name), 0);
    const { result, text } = await review(folder, (f) => {
      put(join(f, 'two.db'), 'changed');
      chmodSync(join(f, 'three.db'), 0o644);
      chmodSync(join(f, 'four.db'), 0);
    });
    expect(result).toMatchObject({ setAside: [], stays: ['two.db'] });
    expect(text).toMatch(/could not be read: four\.db, ignored, one\.db, three\.db\n/);
    chmodSync(join(folder, 'src/one.txt'), 0);
    const second = await review(folder, () => undefined);
    expect(needsOf(second.result, second.place).message).toContain('Nobody can tell the state of');
    // It is closed as before.
    expect(statSync(join(folder, 'src/one.txt')).mode & 0o777).toBe(0);
  });

  describe('and does not start where nobody could tell', () => {
    const refused = async (folder: string, settings = {}) => {
      const act = () => {
        put(join(folder, 'x'), 'x');
      };
      const { result, place } = await review(folder, act, settings);
      expect(existsSync(join(folder, 'x'))).toBe(false);
      return needsOf(result, place);
    };

    it('because there is no repository, or Git does not trust it', async () => {
      const folder = newFolder();
      expect((await refused(folder)).message).toContain('is not in a Git repository');
      put(join(folder, '.git'), 'gitdir: nowhere\n');
      const { message, next } = await refused(folder);
      // What follows are the words of Git, and each version has its own.
      expect(message).toMatch(/Nobody can tell the state of .*: fatal: /s);
      expect(next).toContain('git status');
    });

    it('because others use the same repository', async () => {
      const main = project();
      const second = join(newFolder('second'), 'tree');
      git(main, 'worktree', 'add', '--quiet', second);
      for (const folder of [main, second]) {
        const { message, next } = await refused(folder);
        expect(message).toContain('shares its Git repository');
        expect(next).toContain('git clone --no-hardlinks');
      }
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
      for (const place of [join(folder, 'ignored/run'), join(link, 'run')])
        expect((await refused(folder, { folder: place })).message).toContain(text);
    });

    it('because a copy of the project would fill the disk', async () => {
      const folder = project();
      put(join(folder, 'large.bin'), 'x'.repeat(65 * 1024 * 1024));
      const spy = vi.spyOn(Contents.prototype, 'free').mockReturnValue(1024 ** 3 - 1);
      const place = join(newFolder('run'), 'sessions');
      const { message, next } = await refused(folder, { folder: place });
      expect(message).toContain('would leave less than 1 GB free on the disk.');
      expect(next).toContain('there is room on the disk');
      expect(existsSync(join(place, 'before'))).toBe(false);
      spy.mockRestore();
      expect((await review(folder, () => undefined)).result.outcome).toBe('done');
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
      const left = asAfterACrash(place);
      writeFileSync(join(left, 'before/project.json'), '{"half":');
      const result = await new Run({ agent: hangs, folder: left }).step(step);
      expect(needsOf(result, left).message).toContain('project.json cannot be read');
    });
  });
});
