// What a rule ignores decides what a session may leave behind. "git status" names exactly that, but it also
// starts the filters of a repository. So the program asks in another way, and here both have to agree.
import { mkdirSync, realpathSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, newFolder, put } from '../../test/helpers.js';
import { random } from '../../test/random.js';
import { ignoredIn } from './git.js';

const NAMES = ['a.txt', 'b.tmp', 'ignored', 'src', 'only', 'é 計', 'x.tmp', 'keep.tmp', '.hidden'];
const RULES = [
  ...['ignored/', '*.tmp', '!keep.tmp', 'only/*', 'src/ignored', '/src/only/', '.hidden', 'é*'],
  ...['**/only/b.tmp', '*', '!*/', '!src', 'src/', 'ignored'],
];

/** The question that is right and has side effects. */
const byStatus = (folder: string) =>
  git(
    folder,
    ...['-c', 'core.quotePath=false', 'status', '--porcelain', '-z', '--no-renames'],
    ...['--ignored=matching', '--untracked-files=all', '--ignore-submodules=all'],
  )
    .split('\0')
    .filter((line) => line.startsWith('!! '))
    .map((line) => line.slice(3).replace(/\/$/, ''))
    .sort();

async function compareOnce(seed: number): Promise<void> {
  const r = random(seed);
  const folder = newFolder('a project');
  const elsewhere = newFolder('elsewhere');
  put(join(elsewhere, 'ignored/x.tmp'), 'x');
  git(folder, 'init', '--quiet');
  const path = () => Array.from({ length: 1 + r.whole(3) }, () => r.pick(NAMES)).join('/');
  const rules = () => Array.from({ length: r.whole(5) }, () => `${r.pick(RULES)}\n`).join('');
  const done: string[] = [];
  const tried = (what: string, work: () => void) => {
    try {
      work();
      done.push(what);
    } catch {
      // A file can be in the place of a folder.
    }
  };
  tried('.gitignore', () => {
    put(join(folder, '.gitignore'), rules());
  });
  for (let i = 0; i < 12; i++) {
    const name = path();
    const file = join(folder, name);
    const deeds: [string, () => void][] = [
      ['folder', () => mkdirSync(file, { recursive: true })],
      ['add', () => git(folder, 'add', '--force', '--', name)],
      [
        'rules in',
        () => {
          put(join(file, '.gitignore'), rules());
        },
      ],
      [
        'repository',
        () => {
          put(join(file, 'n.txt'), 'n');
          git(file, 'init', '--quiet');
          git(file, 'add', '-A');
          git(file, 'commit', '--quiet', '--allow-empty', '-m', 'inside');
        },
      ],
      [
        'link',
        () => {
          mkdirSync(dirname(file), { recursive: true });
          // In the linked folder, it would lead into itself. Git for Windows then goes in until the path is too
          // long, and its commands do not agree about where that is.
          if (realpathSync(dirname(file)).startsWith(realpathSync(elsewhere)))
            throw new Error('This would never end.');
          symlinkSync(elsewhere, file, 'junction');
        },
      ],
    ];
    const write = () => {
      put(file, 'x');
    };
    const [what, work] = r.whole(2) ? ['write', write] : r.pick(deeds);
    tried(`${what} ${name}`, work);
  }
  const names = await ignoredIn(folder);
  const answer = names.map((name) => Buffer.from(name, 'latin1').toString()).sort();
  expect(answer, `seed ${seed}: ${done.join(', ')}`).toEqual(byStatus(folder));
}

/** For longer runs by hand: how many, and where to begin. */
const COUNT = Number(process.env.LIVES ?? 12);
const FIRST = Number(process.env.SEED ?? Math.floor(Math.random() * 1e9));

describe('What Git ignores', () => {
  it('is what "git status" says, in random folders with random rules', async () => {
    for (let i = 0; i < COUNT; i++) await compareOnce(FIRST + i);
  });
});
