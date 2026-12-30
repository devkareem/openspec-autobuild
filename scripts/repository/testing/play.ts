// Plays random steps in any order against simple rules that must always be true. The judge of what arrived
// at the remote is Git itself: every object there is read raw, without the code that is tested.
//
// Each sequence hides exactly one private thing, each kind in turn, so that nothing else can stop the push
// instead. The seeds are fixed, so the same steps come in every run. To play others, or to repeat a failed one:
//   RANDOM_SEED=17 RANDOM_COUNT=1 pnpm vitest run scripts/repository/random-commits.test.ts
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import { git } from '../../../test/helpers.js';
import { push, script, withSearch } from './project.js';

const FIRST = Number(process.env.RANDOM_SEED ?? 1);

/** Everything private that the steps hide somewhere. */
const PRIVATE = new RegExp(
  [
    String.raw`blue(?:[^\p{L}\p{N}]|%20)*heron`,
    '田中太郎',
    String.raw`maria(?:@|%40)heron\.com`,
    'home/maria',
    ['sk', 'ant', 'a1b2'].join('-'),
  ].join('|'),
  'iu',
);
const LIST = 'Blue Heron\n田中太郎\n';

/** All that a repository has, by its id: contents, names of files, messages, and people. */
function everythingIn(folder: string): Map<string, string> {
  const raw = execFileSync('git', ['cat-file', '--batch-all-objects', '--batch'], {
    cwd: folder,
    maxBuffer: Infinity,
  });
  const all = new Map<string, string>();
  for (let at = 0; at < raw.length;) {
    const end = raw.indexOf(10, at);
    const [id = '', , size = '0'] = raw.toString('utf8', at, end).split(' ');
    const content = raw.subarray(end + 1, end + 1 + Number(size));
    at = end + 2 + Number(size);
    all.set(id, `${content.toString('utf8')}\n${content.toString('utf16le')}`);
  }
  return all;
}

const linesOf = (text: string) => text.split('\n').filter(Boolean);

class Play {
  readonly folder: string;
  readonly remote: string;
  readonly steps: string[] = [];
  readonly #next: () => number;
  #count = 0;

  constructor(seed: number, { folder, remote }: { folder: string; remote: string }) {
    let state = seed * 104729;
    this.#next = () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 2 ** 32;
    };
    for (let skip = 0; skip < 5; skip++) this.#next();
    Object.assign(this, { folder, remote });
    this.folder = folder;
    this.remote = remote;
  }

  one<T>(...all: readonly T[]): T {
    return all[Math.floor(this.#next() * all.length)] as T;
  }

  number = () => ++this.#count;

  name = () => this.one('Blue Heron', 'blue-heron', 'BlueHeron', 'com.blue.heron', '田中太郎様');

  secret = () =>
    this.one(
      this.name(),
      this.name(),
      ['maria', 'heron.com'].join(this.one('@', '%40')),
      ['', 'home', 'maria', 'x'].join('/'),
      ['sk', 'ant', 'a1b2c3'].join('-'),
    );

  git = (...args: string[]) => git(this.folder, ...args);

  save(path: string, content: string | Buffer): void {
    mkdirSync(dirname(join(this.folder, path)), { recursive: true });
    writeFileSync(join(this.folder, path), content);
  }

  commit(message = 'Fine', person = 'Test'): void {
    this.git('add', '--all');
    this.git('-c', `user.name=${person}`, 'commit', '--quiet', '--allow-empty', '-m', message);
  }

  /** Somebody else brings something into the main branch there. */
  othersGoOn(): void {
    const other = `${this.folder} of others ${this.number()}`;
    git(this.folder, 'clone', '--quiet', this.remote, other);
    writeFileSync(
      join(other, `theirs${this.#count}.txt`),
      this.one('theirs', 'theirs', this.secret()),
    );
    git(other, 'add', '--all');
    const person = `user.name=${this.one('Test', 'Test', this.name())}`;
    git(other, '-c', person, 'commit', '--quiet', '-m', this.one('Main', `Main ${this.secret()}`));
    git(other, 'push', '--quiet', 'origin', 'HEAD:main');
    rmSync(other, { recursive: true, force: true });
  }

  /** Steps that hide nothing. */
  readonly #harmless: Record<string, () => void> = {
    'a clean file': () => {
      this.save(`f${this.number()}.txt`, `text ${this.#count}`);
      this.commit();
    },
    'files are removed': () => {
      for (const file of readdirSync(this.folder))
        if (/^f\d/.test(file)) rmSync(join(this.folder, file));
      this.commit();
    },
    'files get another name': () => {
      for (const file of readdirSync(this.folder))
        if (/^f\d|heron|田中/i.test(file))
          renameSync(join(this.folder, file), join(this.folder, `d${this.number()}`));
      this.commit();
    },
    'a merge': () => {
      this.merge('Merge', () => undefined);
    },
    'a tag': () => {
      this.git('tag', '-a', `t${this.number()}`, '-m', 'Fine');
    },
    'others go on': () => {
      this.others('Main', 'theirs');
    },
    fetch: () => {
      this.git('fetch', '--quiet');
    },
    'the main branch is merged': () => {
      this.git('fetch', '--quiet');
      this.git('merge', '--quiet', 'origin/main');
    },
  };

  merge(message: string, change: () => void, inSide = 'x'): void {
    const side = `side${this.number()}`;
    this.git('switch', '--quiet', '-c', side);
    this.save(`${side}.txt`, inSide);
    this.commit('Side');
    this.git('switch', '--quiet', 'work');
    this.save(`w${this.#count}.txt`, 'w');
    this.commit();
    this.git('merge', '--quiet', '--no-ff', '--no-commit', side);
    change();
    this.commit(message);
  }

  /** Somebody else brings something into the main branch there. */
  others(message: string, text: string, person = 'Test'): void {
    const other = `${this.folder} of others ${this.number()}`;
    git(this.folder, 'clone', '--quiet', this.remote, other);
    writeFileSync(join(other, `theirs${this.#count}.txt`), text);
    git(other, 'add', '--all');
    git(other, '-c', `user.name=${person}`, 'commit', '--quiet', '-m', message);
    git(other, 'push', '--quiet', 'origin', 'HEAD:main');
    rmSync(other, { recursive: true, force: true });
  }

  harmless(): void {
    for (let left = this.one(0, 1, 2); left > 0; left--) {
      const name = this.one(...Object.keys(this.#harmless));
      this.steps.push(name);
      this.#harmless[name]?.();
    }
  }
}

const file = (play: Play, text: string | Buffer) => {
  play.save(`f${play.number()}.txt`, text);
  play.commit();
};
const tag = (play: Play, person: string, message: string) => {
  play.git('-c', `user.name=${person}`, 'tag', '-a', `t${play.number()}`, '-m', message);
};

/** Every place where something private can hide, and what is pushed then. */
type Hidden = Record<string, (play: Play) => string[]>;

export const IN_COMMITS: Hidden = {
  'in a file': (play) => (file(play, `a\nb ${play.secret()} c`), ['work']),
  'in a file of PowerShell': (play) => (
    file(play, Buffer.from(`\ufeffa\n${play.secret()}`, 'utf16le')),
    ['work']
  ),
  'in a picture': (play) => (
    file(play, Buffer.concat([Buffer.from([0x89, 0x50, 0, 0]), Buffer.from(` ${play.name()} `)])),
    ['work']
  ),
  'in the name of a file': (play) => (
    play.save(`${play.name()}/x.txt`, 'x'),
    play.commit(),
    ['work']
  ),
  'in a message': (play) => (play.commit(`Fine\n\nfor ${play.secret()}`), ['work']),
  'in who wrote a commit': (play) => (play.commit('Fine', play.name()), ['work']),
  'on a side that was merged': (play) => (
    play.merge('Merge', () => undefined, play.secret()),
    ['work']
  ),
  'only in a merge itself': (play) => (
    play.merge('Merge', () => {
      play.save('w.txt', play.secret());
    }),
    ['work']
  ),
};

export const AROUND_THEM: Hidden = {
  'in the message of a tag': (play) => (tag(play, 'Test', play.secret()), ['work', '--tags']),
  'in who made a tag': (play) => (tag(play, play.name(), 'Fine'), ['--tags']),
  'in the name of a branch': (play) => (play.commit(), ['work:refs/heads/for-blue-heron']),
  'in the name of another repository inside': (play) => {
    play.git(
      'update-index',
      '--add',
      '--cacheinfo',
      `160000,${play.git('rev-parse', 'HEAD').trim()},blue-heron`,
    );
    play.git('commit', '--quiet', '-m', 'Part');
    play.git('rm', '--quiet', '--cached', 'blue-heron');
    play.git('commit', '--quiet', '-m', 'Without it');
    return ['work'];
  },
  nowhere: (play) => (play.commit(), ['work']),
  // The main branch there shows these already. They stop nothing.
  'in a file of others': (play) => (play.others('Main', play.secret()), bring(play)),
  'in a message of others': (play) => (play.others(`Main ${play.secret()}`, 'x'), bring(play)),
  'in who wrote for others': (play) => (play.others('Main', 'x', play.name()), bring(play)),
  'in who writes again after it was seen for others': (play) => {
    const person = play.name();
    play.others('Main', 'x', person);
    bring(play);
    play.commit('Fine', person);
    return ['work'];
  },
};
const OF_OTHERS = / of others$| for others$|^nowhere$/;

function bring(play: Play): string[] {
  play.git('fetch', '--quiet');
  play.git('merge', '--quiet', 'origin/main');
  return ['work'];
}

/** What arrived there with a push, except what the main branch there had already. */
function arrived(before: Map<string, string>, after: Map<string, string>): string[] {
  const shown = [...before.values()].join('\n');
  return [...after]
    .filter(([id]) => !before.has(id))
    .map(([, text]) =>
      text.replace(/^(?:author|committer) (.*>) \d+ .*$/gm, (line, person: string) =>
        shown.includes(person) ? '' : line,
      ),
    );
}

/** One sequence for each place, and more when somebody asks for them. */
export function playEach(hidden: Hidden): void {
  const places = Object.keys(hidden);
  const count = Number(process.env.RANDOM_COUNT ?? places.length);
  it.each(
    Array.from({ length: count }, (_, index) => {
      const seed = FIRST + index;
      return [places[(seed - 1) % places.length] ?? '', seed] as const;
    }),
  )('something private %s is treated right (seed %i)', async (where, seed) => {
    const play = new Play(seed, await withSearch(LIST));
    const { folder, remote, steps } = play;
    const about = () => `seed ${seed}, private ${where}: ${steps.join(', ')}`;
    play.harmless();
    steps.push(`HIDDEN ${where}`);
    const what = hidden[where]?.(play) ?? [];
    play.harmless();
    // Nothing else can stop the push then: this copy knows the newest main branch there.
    play.git('fetch', '--quiet');

    const to = play.one('origin', 'origin', remote);
    steps.push(`push ${to === remote ? 'to the address' : to} ${what.join(' ')}`);
    const said = await script(folder, 'search.ts');
    const before = everythingIn(remote);
    const { code, err } = await push(folder, to, ...what);
    const after = everythingIn(remote);

    // 1. It is stopped when it is new there, and in no other case.
    const isNew = !OF_OTHERS.test(where);
    expect(code !== 0, `${about()}\n${err}`).toBe(isNew);
    // 2. Then nothing at all arrives. Else nothing private does, except what was there.
    if (isNew) expect([...after.keys()].sort(), about()).toEqual([...before.keys()].sort());
    else
      for (const text of arrived(before, after))
        expect(PRIVATE.exec(text)?.[0], about()).toBeUndefined();
    // 3. No message repeats it.
    const words = err.replace(/^(?:error|To|hint| [*!+ ]).*$/gm, '') + said.out + said.err;
    expect(words, about()).not.toMatch(PRIVATE);
    // 4. The search said the same before, for everything that belongs to the branch.
    if (what[0] === 'work' && !where.includes('tag'))
      expect(said.code, `${about()}\n${said.out}${said.err}`).toBe(isNew ? 1 : 0);

    // 5. There is always a way out: clean files, and one new commit. The work of others stays.
    for (const path of linesOf(play.git('-c', 'core.quotePath=false', 'ls-files')))
      if (!/^(?:theirs|scripts|src|\.github|package|\.gitignore)/.test(path))
        rmSync(join(folder, path), { recursive: true, force: true });
    play.save('result.txt', 'fine');
    const together = await script(folder, 'one-commit.ts', ['Together']);
    expect(together, about()).toMatchObject({ code: 0, err: '' });
    const base = play.git('merge-base', 'origin/main', 'HEAD').trim();
    const theirs = linesOf(play.git('ls-tree', '-r', '--name-only', base));
    expect(linesOf(play.git('ls-files')), about()).toEqual(expect.arrayContaining(theirs));
    const out = await push(folder, 'origin', 'work:refs/heads/result');
    expect(out.code, `${about()}\n${out.err}`).toBe(0);
  });
}
