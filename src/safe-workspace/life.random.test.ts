// Random lives of a copy. Sessions work in it, the person goes on meanwhile, programs end in the middle, and
// somebody cleans up again and again. There are two models, and both are simple. One says when a copy is a plain
// one, with other questions to Git than the program has. So the program has to keep every other copy, and to name
// each reason. The other one knows each piece of work only as a text that is nowhere else. As soon as the copy
// is gone, a branch of the person has to lead to it. It does not know how Git keeps any of them.
// And one thing is true at each step: what the program does only ever adds to the repository of the person.
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { add, follow, newLibrary, newProject, newRepository, nothing } from '../../test/copies.js';
import { git, newFolder, photograph, put } from '../../test/helpers.js';
import { random } from '../../test/random.js';
import { asProblem, Problem } from '../messages/index.js';
import { runFolderOf } from '../run-folder/index.js';
import { bringBack, findCopy, makeCopy, removeCopy, type Copy } from './index.js';

const linesOf = (text: string) => text.split('\n').filter(Boolean);
/** Everything that one of these leads to, as Git names it. */
const objectsIn = (repository: string, ...from: string[]) =>
  new Set(
    linesOf(git(repository, 'rev-list', '--objects', ...from)).map((line) => line.slice(0, 40)),
  );
const has = (repository: string, commit: string) => {
  try {
    return git(repository, 'cat-file', '-t', commit) === 'commit\n';
  } catch {
    return false;
  }
};
/** The name that Git gives to a file with this text. */
const idOf = (text: string) =>
  createHash('sha1').update(`blob ${text.length}\0${text}`).digest('hex');

/** Every reason to keep a copy, and the words for it. */
const WORDS = {
  repository: /another repository in /,
  progress: /something that Git has not finished/,
  files: /files that are not committed: /,
  stash: /[:;] (a stash|\d+ stashes)[;.]/,
  names: /something that only a name of Git leads to, and no commit: /,
  start: /does not have the commit that the run began with/,
  commits: /commits that no branch of yours has: /,
};
type Reason = keyof typeof WORDS;

class Life {
  readonly done: string[] = [];
  readonly #r: ReturnType<typeof random>;
  readonly #project: string;
  readonly #drive = newFolder('drive');
  /** Where the person pushes to, now and then. */
  readonly #store = newFolder('store');
  /** Where the submodule comes from. */
  readonly #lib = newLibrary();
  /** The files of the person, apart from their repository. */
  readonly #mine: () => unknown;
  #count = 0;
  /** What the person has committed themselves, and did not push each time. */
  readonly #texts: string[] = [];
  /** The text of each piece of work that is in the copy, and that nobody has thrown away. */
  #pieces: string[] = [];
  /** Every other repository in the copy, by the steps that have made it, and if Git keeps a note of it. */
  #others = new Map<string, 'noted' | 'on its own'>();
  /** Names that lead to no commit, with the text that is behind each. */
  #odd = new Map<string, string>();

  constructor(seed: number) {
    this.#r = random(seed);
    this.#project = newProject({ '.gitignore': 'ignored/\n', 'local.txt': 'local\n' });
    git(this.#project, ...add, 'add', this.#lib, 'libs/one');
    git(this.#project, 'commit', '--quiet', '-m', 'with a submodule');
    git(this.#store, 'clone', '--quiet', '--bare', this.#project, '.');
    for (const name of ['mine.txt', 'work/mine.txt', 'work-part/mine.txt'])
      put(join(this.#drive, name), 'mine\n');
    // The folder itself changes when something is made in it.
    this.#mine = () => [
      ...['mine.txt', 'work', 'work-part'].map((name) => photograph(join(this.#drive, name))),
      ...['.gitignore', 'local.txt'].map((name) => readFileSync(join(this.#project, name), 'utf8')),
    ];
  }

  /**
   * Whatever the program does here, the files of the person stay as they are, each branch of theirs is still there,
   * and it leads to everything that it has led to before.
   */
  async #onlyAdds<Value>(work: () => Promise<Value>): Promise<Value> {
    const branches = () =>
      linesOf(
        git(this.#project, 'for-each-ref', '--format=%(objectname) %(refname)', 'refs/heads'),
      );
    const [files, before] = [this.#mine(), branches()];
    const value = await work();
    expect(this.#mine()).toEqual(files);
    const after = branches();
    for (const one of before.filter((line) => !after.includes(line))) {
      const [id = '', name = ''] = one.split(' ');
      expect(
        after.some((line) => line.endsWith(` ${name}`)),
        `${name} is gone`,
      ).toBe(true);
      const lost = git(this.#project, 'rev-list', id, `^${name}`);
      expect(lost, `${name} has lost a commit`).toBe('');
    }
    return value;
  }

  /** A name that is nowhere else. */
  #name = () => `piece-${++this.#count}`;

  /** Git can refuse a step, such as a change of the branch with open files. Then it has not happened. */
  async #tried(what: string, work: () => unknown): Promise<void> {
    try {
      await work();
      this.done.push(what);
    } catch (error) {
      // Only what Git itself has refused, and never a mistake of the program or a check that fails.
      if (typeof (error as { status?: unknown }).status !== 'number') throw error;
      this.done.push(`(${what})`);
    }
  }

  /** What a session or the program can do in the copy. */
  #inCopy(copy: Copy): [string, () => unknown][] {
    const { folder } = copy;
    const name = this.#name();
    const inGit = (...args: string[]) => git(folder, '-c', 'core.editor=true', ...args);
    /** What somebody writes over before it is in a commit is gone, and that is no matter of the program. */
    const write = (file: string, text = name) => {
      const path = join(folder, file);
      const before = existsSync(path) ? readFileSync(path, 'utf8') : '';
      if (this.#pieces.includes(before) && !objectsIn(folder, '--all').has(idOf(before)))
        this.#pieces = this.#pieces.filter((piece) => piece !== before);
      put(path, text);
      this.#pieces.push(text);
    };
    const commit = (text = name) => {
      write(`${text}.txt`, text);
      inGit('add', '-A');
      inGit('commit', '--quiet', '-m', text);
    };
    /** A file that Git knows. */
    const change = () => {
      write(this.#r.pick(linesOf(inGit('ls-files', 'a.txt', 'piece-*.txt'))), this.#name());
    };
    // Git drops what nothing names any more, such as a commit without a branch that somebody has left. So does
    // the program, and a life never leaves one like that.
    const keep = () => inGit('tag', this.#name());
    const other = (path: string, how: 'noted' | 'on its own', make: () => unknown) => () => {
      make();
      // Git fetches no submodule when the commit that has added it is thrown away.
      if (how === 'on its own' || existsSync(join(folder, path, '.git')))
        this.#others.set(path, how);
    };
    const ignored = `ignored/${name}`;
    const from = pathToFileURL(this.#lib).href;
    const withRepository: [string, () => unknown][] = [
      [
        'a repository of its own',
        other(name, 'on its own', () => {
          newRepository(join(folder, name));
        }),
      ],
      [
        'an ignored repository',
        other(ignored, 'on its own', () => {
          newRepository(join(folder, ignored));
        }),
      ],
      [
        'a repository without files',
        other(ignored, 'on its own', () => inGit('init', '--quiet', '--bare', ignored)),
      ],
      [
        'a library with only its newest commit',
        other(ignored, 'on its own', () => inGit('clone', '--quiet', '--depth=1', from, ignored)),
      ],
      [
        'another worktree',
        other(ignored, 'noted', () => inGit('worktree', 'add', '--quiet', ignored, '-b', name)),
      ],
      ['the submodule', other('libs/one', 'noted', () => git(folder, ...add, 'update', '--init'))],
    ];
    const open: [string, () => unknown][] = [
      [
        'a file',
        () => {
          write(`${name}.txt`);
        },
      ],
      ['a changed file', change],
      [
        'a file in the folder of the submodule',
        () => {
          write(`libs/one/${name}.txt`);
        },
      ],
      [
        'a file that Git overlooks',
        () => {
          inGit('update-index', '--skip-worktree', 'local.txt');
          write('local.txt');
        },
      ],
      ['Git looks at it again', () => inGit('update-index', '--no-skip-worktree', 'local.txt')],
    ];
    const odd = (ref: string, make: () => string) => () => {
      write(`${name}.txt`);
      inGit('add', `${name}.txt`);
      inGit('update-ref', ref, make().trim());
      this.#odd.set(ref, name);
      inGit('rm', '--quiet', '--force', `${name}.txt`);
    };
    const named: [string, () => unknown][] = [
      ['a tag of a file', odd(`refs/tags/${name}`, () => inGit('rev-parse', `:${name}.txt`))],
      ['a snapshot', odd(`refs/snapshots/${name}`, () => inGit('write-tree'))],
      [
        'such a name is thrown away',
        () => {
          if (this.#odd.size === 0) return;
          const [ref, text] = this.#r.pick([...this.#odd]);
          inGit('update-ref', '-d', ref);
          this.#odd.delete(ref);
          this.#pieces = this.#pieces.filter((piece) => piece !== text);
        },
      ],
    ];
    const inBetween: [string, () => unknown][] = [
      [
        'a stash',
        () => {
          change();
          inGit('stash', 'push', '--quiet', '--include-untracked', '-m', name);
        },
      ],
      ['the stash is taken back', () => inGit('stash', 'pop', '--quiet')],
      [
        'a stopped rebase',
        () => {
          keep();
          change();
          inGit('rebase', '--quiet', '--autostash', '--exec', 'false', 'HEAD~1');
        },
      ],
      [
        'the rebase goes on',
        () => {
          keep();
          inGit('rebase', '--continue');
        },
      ],
      [
        'a stopped merge',
        () => {
          keep();
          inGit('checkout', '--quiet', '--detach');
          commit();
          const one = inGit('rev-parse', 'HEAD').trim();
          keep();
          inGit('checkout', '--quiet', '--detach', 'HEAD~1');
          // In the other one too, so that Git has something to merge.
          commit(this.#name());
          change();
          inGit('merge', '--quiet', '--autostash', '--no-commit', one);
        },
      ],
      ['the merge goes on', () => inGit('merge', '--continue')],
    ];
    const amend = () => {
      inGit('commit', '--quiet', '--amend', '-m', `${name} amended`);
    };
    const throwAway = () => {
      inGit('reset', '--quiet', '--hard', 'HEAD~1');
      // With it goes what nothing in the copy leads to any more. The person can have it all the same.
      const left = objectsIn(folder, '--all', ...linesOf(inGit('stash', 'list', '--format=%H')));
      const onDisk = linesOf(inGit('ls-files', '--others', '--cached', '--', '*.txt'))
        .map((file) => join(folder, file))
        .concat(this.#inSubmodule(folder))
        .filter((file) => existsSync(file))
        .map((file) => readFileSync(file, 'utf8'));
      this.#pieces = this.#pieces.filter(
        (piece) => left.has(idOf(piece)) || onDisk.includes(piece),
      );
    };
    const finished: [string, () => unknown][] = [
      [
        'a commit',
        () => {
          commit();
        },
      ],
      ['a tag', keep],
      ['a branch', () => inGit('checkout', '--quiet', '-b', name)],
      [
        'no branch',
        () => {
          keep();
          inGit('checkout', '--quiet', '--detach');
        },
      ],
      [
        'the branch of the run',
        () => {
          keep();
          inGit('checkout', '--quiet', copy.branch);
        },
      ],
      ['Git tidies up', () => inGit('gc', '--quiet')],
      ['the last commit gets other words', amend],
      ['the last commit is thrown away', throwAway],
      [
        'a change comes back, and then a session changes its mind',
        async () => {
          commit();
          await this.#bringBack(copy);
          this.#r.pick([amend, throwAway])();
          await this.#bringBack(copy);
        },
      ],
      ['results come back', () => this.#bringBack(copy)],
    ];
    return this.#r.pick([withRepository, open, named, inBetween, finished, finished, finished]);
  }

  /** Git keeps nothing of these any more, and the copy can be a plain one again. */
  #without(copy: Copy): void {
    const all = [...this.#others.keys()].filter((path) => path !== 'libs/one');
    if (all.length === 0) return;
    const path = this.#r.pick(all);
    if (this.#others.get(path) === 'noted') git(copy.folder, 'worktree', 'remove', '--force', path);
    else rmSync(join(copy.folder, path), { recursive: true });
    this.#others.delete(path);
    this.done.push(`without ${path}`);
  }

  /** The person gets the newest state, or learns how, and sometimes does that. */
  async #bringBack(copy: Copy): Promise<void> {
    const brought = await this.#onlyAdds(() => bringBack(copy));
    const newest = git(copy.folder, 'rev-parse', copy.branch);
    if (brought.isUpToDate) expect(git(this.#project, 'rev-parse', copy.branch)).toBe(newest);
    else {
      this.done.push(brought.message);
      if (this.#r.whole(2)) return;
      expect(() => {
        follow(brought.next, this.#project);
      }).not.toThrow();
      expect(objectsIn(this.#project, '--branches').has(newest.trim())).toBe(true);
    }
  }

  /** Git says nothing about files in the place of a submodule that nobody has fetched. */
  #inSubmodule(folder: string): string[] {
    const place = join(folder, 'libs/one');
    if (this.#others.has('libs/one') || !existsSync(place)) return [];
    return readdirSync(place).map((file) => join(place, file));
  }

  #personCommits(): void {
    const text = `mine-${++this.#count}`;
    put(join(this.#project, `${text}.txt`), text);
    git(this.#project, 'add', '-A');
    git(this.#project, 'commit', '--quiet', '-m', text);
    this.#texts.push(text);
  }

  #ofPerson(copy: Copy): [string, () => unknown][] {
    const inGit = (...args: string[]) => git(this.#project, ...args);
    return [
      [
        'the person commits',
        () => {
          this.#personCommits();
        },
      ],
      ['the person is on the branch of the run', () => inGit('checkout', '--quiet', copy.branch)],
      ['the person is on main', () => inGit('checkout', '--quiet', 'main')],
      ['the person deletes the branch of the run', () => inGit('branch', '-D', copy.branch)],
      [
        'the person writes their commit anew',
        () => inGit('commit', '--quiet', '--amend', '-m', `better-${++this.#count}`),
      ],
      ['the person pushes', () => inGit('push', '--quiet', '--force', this.#store, 'main')],
      [
        'THE PERSON CLONES IT ANEW',
        () => {
          const anew = join(newFolder(), 'anew');
          git(this.#store, 'clone', '--quiet', this.#store, anew);
          rmSync(this.#project, { recursive: true });
          renameSync(anew, this.#project);
        },
      ],
    ];
  }

  /** Every reason to keep the copy. */
  #reasons({ folder, start }: Copy): Reason[] {
    const files = git(folder, 'status', '--porcelain', '--ignore-submodules=dirty') !== '';
    const overlooked = git(folder, 'ls-files', '-v', 'local.txt').startsWith('S');
    const theirs = objectsIn(this.#project, '--branches');
    const hasStart = has(this.#project, start);
    if (hasStart) for (const id of objectsIn(this.#project, start)) theirs.add(id);
    const all = {
      repository: this.#others.size > 0,
      progress:
        [...this.#others.values()].includes('noted') ||
        // Git makes this folder also when it then cannot fetch the submodule.
        existsSync(join(folder, '.git/modules')) ||
        /rebas|still merging|git merge --abort/.test(git(folder, 'status')),
      files:
        files ||
        this.#inSubmodule(folder).length > 0 ||
        (overlooked && readFileSync(join(folder, 'local.txt'), 'utf8') !== 'local\n'),
      stash: git(folder, 'stash', 'list') !== '',
      names: this.#odd.size > 0,
      start: !hasStart,
      commits: linesOf(git(folder, 'log', '--all', '--format=%H')).some((id) => !theirs.has(id)),
    };
    return (Object.keys(all) as Reason[]).filter((reason) => all[reason]);
  }

  async #clean(): Promise<{ problem: Problem; reasons: Reason[] } | undefined> {
    const copy = findCopy(this.#project);
    const reasons = copy ? this.#reasons(copy) : [];
    const problem = await this.#onlyAdds(() =>
      removeCopy(this.#project).then(() => undefined, asProblem),
    );
    const found = (Object.keys(WORDS) as Reason[]).filter((reason) =>
      WORDS[reason].test(problem?.message ?? ''),
    );
    expect(found, problem?.message).toEqual(reasons);
    if (!copy || !problem) {
      expect(problem).toBeUndefined();
      if (copy) this.#isGone(copy);
      return undefined;
    }
    expect(problem.next).toContain(`delete the folder ${copy.folder} yourself`);
    expect(existsSync(copy.folder)).toBe(true);
    this.done.push(`KEPT: ${reasons.join(', ')}`);
    return { problem, reasons };
  }

  #isGone(copy: Copy): void {
    const theirs = objectsIn(this.#project, '--branches');
    expect(this.#pieces.filter((piece) => !theirs.has(idOf(piece)))).toEqual([]);
    expect(existsSync(copy.folder)).toBe(false);
    this.#forget();
    this.done.push('CLEAN');
  }

  #forget(): void {
    this.#others.clear();
    this.#odd.clear();
    this.#pieces = [];
  }

  /** The person does what the program says, until the copy is gone. */
  async #cleanUntilItIsGone(): Promise<void> {
    for (let rounds = 0; ; rounds++) {
      const copy = findCopy(this.#project);
      const kept = await this.#clean();
      if (!copy || !kept) return;
      // Each of these is needed once at most, apart from the commits of the person themselves.
      if (rounds > 4) throw new Error('The advice leads in a circle.');
      if (kept.problem.next.includes(': git fetch')) {
        follow(kept.problem.next, this.#project);
        expect(this.#reasons(copy)).not.toContain('commits');
        // Also the older ones, which have no name.
        for (const id of linesOf(git(copy.folder, 'stash', 'list', '--format=%H')))
          expect(has(this.#project, id)).toBe(true);
      } else if (rounds === 0 && kept.reasons.join() === 'files') {
        git(copy.folder, 'add', '-A');
        await this.#tried('the files are committed', () =>
          git(copy.folder, 'commit', '--quiet', '-m', 'the rest'),
        );
      } else await this.#deleteByHand(copy);
    }
  }

  async #deleteByHand(copy: Copy): Promise<void> {
    rmSync(copy.folder, { recursive: true });
    this.#forget();
    this.done.push('DELETED BY HAND');
    const removed = await removeCopy(this.#project).catch(asProblem);
    if (dirname(copy.folder) !== this.#drive) {
      expect(removed).toMatchObject({ folder: copy.folder, wasGone: true });
      return;
    }
    // Its drive could be away, so the person says that it is gone.
    const note = join(runFolderOf(this.#project), 'copy.json');
    expect((removed as Problem).next).toContain(
      `delete this file too, and it is forgotten: ${note}`,
    );
    rmSync(note);
  }

  /** A program has ended while it made or removed a copy. What is there then has the name of a part. */
  #breakOff(copy: Copy): void {
    const folder = join(this.#drive, 'work-0000');
    const note = { ...copy, folder, workIn: folder };
    mkdirSync(join(`${folder}-part`, '.git'), { recursive: true });
    writeFileSync(join(`${folder}-part`, 'half.txt'), 'half\n');
    writeFileSync(join(runFolderOf(this.#project), 'copy.json'), JSON.stringify(note));
    this.done.push('BROKEN OFF');
  }

  /** A program has ended while it looked at the copy. It gets its own name back, with everything in it. */
  async #endInTheLook(copy: Copy): Promise<void> {
    renameSync(copy.folder, `${copy.folder}-held`);
    expect(findCopy(this.#project)).toBeUndefined();
    const again = await makeCopy({ project: this.#project, agreed: nothing });
    expect(again).toMatchObject({ copy, isNew: false });
    this.done.push('ENDED IN THE LOOK');
  }

  /** While this folder is away, nobody can tell if the copy may go. */
  async #away(folder: string, what: RegExp): Promise<void> {
    renameSync(folder, `${folder} away`);
    await expect(removeCopy(this.#project)).rejects.toThrow(what);
    renameSync(`${folder} away`, folder);
    this.done.push(`AWAY FOR A MOMENT: ${what.source}`);
  }

  async play(steps: number): Promise<void> {
    let last: Copy | undefined;
    for (let i = 0; i < steps; i++) {
      const copy = findCopy(this.#project);
      if (!copy) {
        if (last && this.#r.whole(3) === 0) {
          this.#breakOff(last);
          if (this.#r.whole(2)) await this.#clean();
        }
        // Not pushed yet. So when the person loses their repository, only the copy has it.
        if (this.#r.whole(2))
          await this.#tried('mine first', () => {
            this.#personCommits();
          });
        const where = this.#r.whole(2) ? { folder: this.#drive } : {};
        last = (await makeCopy({ project: this.#project, agreed: nothing, ...where })).copy;
        const inStart = objectsIn(this.#project, last.start);
        this.#pieces = this.#texts.filter((text) => inStart.has(idOf(text)));
        this.done.push(`COPY in ${where.folder ? 'the drive' : 'its place'}`);
        continue;
      }
      const kind = this.#r.whole(17);
      if (kind < 2) await this.#clean();
      else if (kind === 2) await this.#away(join(copy.folder, '.git'), /^Nobody can tell if/);
      else if (kind === 3)
        await this.#away(
          join(this.#project, '.git'),
          /^Nobody can tell if .*project: not a git repository/,
        );
      else if (kind === 4 && dirname(copy.folder) === this.#drive)
        await this.#away(this.#drive, /is not there/);
      else if (kind === 5) this.#without(copy);
      else if (kind === 6) await this.#endInTheLook(copy);
      else
        await this.#tried(...this.#r.pick(kind < 10 ? this.#ofPerson(copy) : this.#inCopy(copy)));
    }
    await this.#cleanUntilItIsGone();
    expect(readdirSync(this.#drive).sort()).toEqual(['mine.txt', 'work', 'work-part']);
    expect(
      readdirSync(runFolderOf(this.#project)).filter((name) => name.startsWith('work')),
    ).toEqual([]);
  }

  end(): void {
    for (const folder of [this.#drive, this.#project, this.#store, this.#lib])
      rmSync(folder, { recursive: true, force: true });
  }
}

// A life starts Git some hundred times, and on Windows each start takes many times as long.
const COUNT = Number(process.env.LIVES ?? (process.platform === 'win32' ? 1 : 8));
const FIRST = Number(process.env.SEED ?? Math.floor(Math.random() * 1e9));

describe('The copy can be removed', () => {
  it.each(Array.from({ length: COUNT }, (_, i) => FIRST + i))(
    'and no work is lost, whatever happens to it (SEED=%i LIVES=1)',
    async (seed) => {
      const life = new Life(seed);
      try {
        await life.play(20);
      } catch (error) {
        throw new Error(`SEED=${seed} LIVES=1 repeats this life:\n${life.done.join('\n')}`, {
          cause: error,
        });
      }
      life.end();
    },
  );
});
