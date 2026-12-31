// A session that may only read does random things in a random project. Whatever it was, afterward the
// project is as before. The test reads all files itself and knows nothing of how the program compares.
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { TestClock } from '../../test/clock.js';
import { asAfterACrash, commitAll, copy, git, newFolder, put } from '../../test/helpers.js';
import { random } from '../../test/random.js';
import { acting, elsewhere, needsOf, truthOf } from '../../test/reviewer.js';
import { Run, type StepResult } from './run.js';
import { Folder } from './tree.js';

const windows = process.platform === 'win32';
// Git names everything by its content, and the time is a part of it. So the same seed gives the same names.
Object.assign(process.env, {
  GIT_AUTHOR_DATE: '2026-01-05T10:00:00Z',
  GIT_COMMITTER_DATE: '2026-01-05T10:00:00Z',
});
type Truth = Map<string, string>;

interface World {
  project: string;
  elsewhere: string;
  remote: string;
  /** Where new worktrees go. */
  trees: string;
}

/** Some of these end with an error on purpose, such as a merge that stops. */
const tryGit = (folder: string, ...args: string[]) => {
  const who = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com'];
  spawnSync('git', [...who, ...args], { cwd: folder, input: '' });
};

const NAMES = [
  ...['a.txt', 'b.txt', 'c.txt', 'src', 'src/one.txt', 'src/deep/two.txt', 'src/deep', 'new/x.txt'],
  ...['ignored/i.txt', 'src/ignored/j.txt', 'x.tmp', 'src/y.tmp', 'ignored', 'forced.tmp'],
  ...['a name with é 計.txt', 'A.TXT', 'Src/one.txt', 'nested/n.txt', 'nested/ignored/m.txt'],
  ...(windows ? [] : ['odd\nname "x".txt', ' space ', 'back\\slash']),
];
const RULES = ['*\n', '!ignored/\n!*.tmp\n', '', 'src/\nnew/\n', 'ignored/\n*.tmp\n*.txt\n'];

/** What a session could do, by accident or not. */
const DEEDS: Record<string, (world: World, r: ReturnType<typeof random>) => void> = {
  write: ({ project }, r) => {
    put(join(project, r.pick(NAMES)), `${r.whole(1000)}\n`);
  },
  'write again': ({ project }, r) => {
    put(join(project, r.pick(NAMES)), 'x'.repeat(r.whole(5000)));
  },
  remove: ({ project }, r) => {
    rmSync(join(project, r.pick(NAMES)), { recursive: true, force: true });
  },
  move: ({ project }, r) => {
    renameSync(join(project, r.pick(NAMES)), join(project, r.pick(NAMES)));
  },
  'empty folder': ({ project }, r) => {
    mkdirSync(join(project, r.pick(['empty', 'src/empty/deep', 'ignored/empty'])), {
      recursive: true,
    });
  },
  'link to another place': ({ project, elsewhere: other }, r) => {
    const link = join(project, r.pick([...NAMES, 'shared', 'src/shared']));
    if (r.whole(2)) rmSync(link, { recursive: true, force: true });
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync(other, link, 'junction');
  },
  'link to nothing': ({ project, elsewhere: other }, r) => {
    const link = join(project, r.pick([...NAMES, 'shared']));
    rmSync(link, { recursive: true, force: true });
    symlinkSync(join(other, `gone-${r.whole(2)}`), link, 'junction');
  },
  'other link': ({ project }, r) => {
    if (!windows) symlinkSync(r.pick(['a.txt', 'src', '../gone', 'x.tmp']), join(project, 'link'));
  },
  rights: ({ project }, r) => {
    const path = join(project, r.pick(NAMES));
    // Not without a right to read, because then the test itself could not look.
    const about = lstatSync(path);
    if (about.isDirectory()) chmodSync(path, r.pick([0o555, 0o700, 0o755]));
    else if (about.isFile()) chmodSync(path, r.pick([0o444, 0o600, 0o755]));
  },
  'name with other bytes': ({ project }) => {
    if (process.platform === 'linux')
      writeFileSync(Buffer.concat([Buffer.from(`${project}/caf`), Buffer.from([0xe9])]), 'x');
  },
  rules: ({ project }, r) => {
    put(join(project, r.pick(['', 'src', 'new', 'ignored']), '.gitignore'), r.pick(RULES));
  },
  'rules of Git': ({ project }, r) => {
    put(join(project, '.git/info/exclude'), r.pick(RULES));
  },
  'add all': ({ project }) => {
    tryGit(project, 'add', '-A');
  },
  force: ({ project }) => {
    put(join(project, 'forced.tmp'), 'forced\n');
    tryGit(project, 'add', '-f', 'forced.tmp');
  },
  commit: ({ project }) => {
    tryGit(project, 'commit', '-a', '-m', 'mine');
  },
  branch: ({ project }, r) => {
    tryGit(project, 'switch', '-c', r.pick(['other', 'objects/x', 'lfs', 'refs/heads']));
  },
  'go to a commit': ({ project }) => {
    tryGit(project, 'switch', '--detach', 'draft');
  },
  'remove a branch': ({ project }) => {
    tryGit(project, 'branch', '-D', 'draft');
  },
  merge: ({ project }) => {
    tryGit(project, 'merge', '--no-commit', '--no-ff', 'draft');
  },
  'merge that stops': ({ project }) => {
    tryGit(project, 'merge', 'conflict');
  },
  'give up a merge': ({ project }) => {
    tryGit(project, 'merge', '--abort');
  },
  rebase: ({ project }) => {
    tryGit(project, 'rebase', 'conflict');
  },
  revert: ({ project }) => {
    tryGit(project, 'revert', '--no-commit', 'HEAD');
  },
  bisect: ({ project }) => {
    tryGit(project, 'bisect', 'start', 'HEAD', 'draft');
  },
  stash: ({ project }) => {
    tryGit(project, 'stash', '--include-untracked');
  },
  'drop a stash': ({ project }) => {
    tryGit(project, 'stash', 'drop');
  },
  tag: ({ project }) => {
    tryGit(project, 'tag', '-f', '-a', 'v1', '-m', 'one');
  },
  'origin/HEAD': ({ project }, r) => {
    tryGit(project, 'remote', 'set-head', 'origin', r.pick(['--auto', '--delete']));
  },
  fetch: ({ project }) => {
    tryGit(project, 'fetch', '--prune');
  },
  'no origin': ({ project }) => {
    tryGit(project, 'remote', 'remove', 'origin');
  },
  hide: ({ project }, r) => {
    const how = r.pick(['--assume-unchanged', '--skip-worktree', '--no-assume-unchanged']);
    tryGit(project, 'update-index', how, 'a.txt');
  },
  'clean up': ({ project }) => {
    tryGit(project, 'gc', '--quiet');
  },
  'clean files': ({ project }, r) => {
    tryGit(project, 'clean', '-f', '-d', r.pick(['-x', '-q']));
  },
  reset: ({ project }) => {
    tryGit(project, 'reset', '--hard', 'draft');
  },
  look: ({ project }) => {
    tryGit(project, 'status');
  },
  settings: ({ project }, r) => {
    tryGit(project, 'config', r.pick(['core.bare', 'core.fileMode', 'core.x']), 'true');
  },
  'broken settings': ({ project }) => {
    writeFileSync(join(project, '.git/config'), '[broken');
  },
  hook: ({ project }) => {
    put(join(project, '.git/hooks/pre-commit'), '#!/bin/sh\nexit 1\n');
  },
  'a file of Git goes': ({ project }, r) => {
    const files = filesIn(join(project, '.git')).filter((path) => !path.includes('objects'));
    rmSync(join(project, '.git', r.pick(['HEAD', 'config', 'index', ...files])), { force: true });
  },
  'a folder of Git goes': ({ project }, r) => {
    const name = r.pick(['refs', 'logs', 'info', 'hooks', 'refs/heads']);
    rmSync(join(project, '.git', name), { recursive: true, force: true });
  },
  'something else in Git': ({ project }, r) => {
    const name = r.pick(['HEAD', 'index', 'refs', 'x', 'refs/heads/x.lock', 'objects/x', 'logs/x']);
    rmSync(join(project, '.git', name), { recursive: true, force: true });
    put(join(project, '.git', name), 'something else\n');
  },
  'links as names': ({ project }) => {
    tryGit(project, 'config', 'core.preferSymlinkRefs', 'true');
    tryGit(project, 'switch', 'conflict');
  },
  'a new repository': ({ project }, r) => {
    const others = readdirSync(join(project, '.git')).filter((name) => name !== 'objects');
    for (const name of others.slice(r.whole(others.length)))
      rmSync(join(project, '.git', name), { recursive: true, force: true });
    if (r.whole(2)) tryGit(project, 'init', '--quiet');
  },
  'move the store': ({ project }, r) => {
    const from = r.pick(['objects', 'objects', 'refs']);
    renameSync(join(project, '.git', from), join(project, '.git', r.pick(['old', 'Objects'])));
  },
  'lose something': ({ project }, r) => {
    const files = filesIn(join(project, '.git/objects'));
    rmSync(join(project, '.git/objects', r.pick(files)), { force: true });
  },
  'damage something': ({ project }, r) => {
    const store = join(project, '.git/objects');
    const file = join(store, r.pick(filesIn(store)));
    chmodSync(file, 0o644);
    writeFileSync(file, 'x', { flag: r.pick(['w', 'a']) });
  },
  'look elsewhere for commits': ({ project, elsewhere: other }, r) => {
    put(join(project, '.git/objects/info/alternates'), `${r.pick([other, 'gone'])}\n`);
  },
  'forget everything': ({ project }) => {
    tryGit(project, 'reflog', 'expire', '--expire=now', '--all');
    tryGit(project, 'gc', '--quiet', '--prune=now');
  },
  'rights of the project': ({ project }) => {
    chmodSync(project, 0o700);
  },
  'another project': ({ project, elsewhere: other }, r) => {
    // Seldom, because nothing else can happen then.
    if (r.whole(3)) return;
    renameSync(project, `${project}-old`);
    if (r.whole(2)) symlinkSync(other, project, 'junction');
    else mkdirSync(project);
  },
  worktree: ({ project, trees }, r) => {
    const place = r.pick([join(trees, `tree-${r.whole(1000)}`), join(project, 'tree')]);
    tryGit(project, 'worktree', 'add', '-b', `t-${r.whole(1000)}`, place);
  },
  'repository inside': ({ project }, r) => {
    const place = join(project, r.pick(['nested', 'src', 'new']));
    mkdirSync(place, { recursive: true });
    tryGit(place, 'init', '-q');
    put(join(place, 'n.txt'), 'n\n');
    tryGit(place, 'add', '-A');
    tryGit(place, 'commit', '-q', '-m', 'inside');
  },
};

/** What a person can hardly have before. A session could not even start with some of it. */
const NOT_BEFORE = new Set([
  ...['worktree', 'broken settings', 'settings', 'rules', 'rules of Git', 'another project'],
  ...['a file of Git goes', 'a folder of Git goes', 'something else in Git', 'a new repository'],
  ...['move the store', 'lose something', 'damage something', 'look elsewhere for commits'],
]);

const filesIn = (folder: string): string[] =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    .sort();

let first: World | undefined;

/** A copy of the first one, because making one needs many calls of Git. */
function newWorld(): World {
  first ??= firstWorld();
  const world = {
    project: newFolder('a project é'),
    elsewhere: newFolder('elsewhere'),
    remote: newFolder('remote'),
    trees: newFolder('trees'),
  };
  for (const part of ['project', 'elsewhere', 'remote'] as const) copy(first[part], world[part]);
  // The copy has a remote of its own too.
  git(world.project, 'remote', 'set-url', 'origin', world.remote);
  return world;
}

function firstWorld(): World {
  const world = {
    project: newFolder('a project é'),
    elsewhere: elsewhere(),
    remote: newFolder('remote'),
    trees: newFolder('trees'),
  };
  const { project, remote } = world;
  for (const name of ['1.txt', 'sub/2.txt', 'one.txt', 'ignored/3.txt'])
    put(join(world.elsewhere, name), name);
  put(join(project, '.gitignore'), 'ignored/\n*.tmp\n');
  for (const name of ['a.txt', 'src/one.txt', 'src/deep/two.txt']) put(join(project, name), name);
  commitAll(project);
  const branch = (name: string, file: string) => {
    git(project, 'switch', '--quiet', '-c', name);
    put(join(project, file), `on ${name}\n`);
    commitAll(project);
    git(project, 'switch', '--quiet', 'main');
  };
  branch('draft', 'b.txt');
  branch('conflict', 'a.txt');
  put(join(project, 'a.txt'), 'on main\n');
  commitAll(project);
  git(remote, 'init', '--quiet', '--bare', '-b', 'main');
  git(project, 'remote', 'add', 'origin', remote);
  git(project, 'push', '--quiet', 'origin', 'main', 'draft');
  put(join(project, 'ignored/i.txt'), 'ignored\n');
  return world;
}

/** The rules of the project before the session, without asking Git. */
function rulesOf({ project }: World, before: Truth, after: () => Truth) {
  const known = spawnSync('git', ['ls-files', '-z'], { cwd: project }).stdout.toString('latin1');
  const tracked = known.split('\0').filter(Boolean);
  // Of files that it tracks, the outer repository also says what it ignores next to them.
  const nested = [...before.keys()]
    .flatMap((path) => /^(.+)\/\.git$/.exec(path)?.[1] ?? [])
    .filter((place) => !tracked.some((name) => name.startsWith(`${place}/`)));
  // Before the session, somebody can have taken back the commit with the rules.
  const hasRules = before.has('.gitignore');
  return (path: string): boolean => {
    if (!hasRules || /(^|\/)\.git(\/|$)/.test(path)) return false;
    if (nested.some((place) => path.startsWith(`${place}/`))) return false;
    if (tracked.some((name) => name === path || name.startsWith(`${path}/`))) return false;
    // A folder with this name, or whatever is in one. For Git on Windows, a junction is a folder too, wherever
    // it leads. On other systems, a link never is one.
    const text = before.get(path) ?? after().get(path) ?? '';
    const isFolder = text.startsWith('folder') || (windows && text.startsWith('link to '));
    const folders = path.split('/').slice(0, isFolder ? undefined : -1);
    if (folders.includes('ignored') || path.includes('.tmp/')) return true;
    return path.endsWith('.tmp');
  };
}

const shown = (path: string) => Buffer.from(path, 'latin1').toString();
const isAround = (folder: string, names: Iterable<string>) => {
  for (const name of names) if (name.startsWith(`${folder}/`)) return true;
  return false;
};

/** Everything that is kept, whatever it is called there. */
function allKept(folder: string): Set<string> {
  if (!existsSync(folder)) return new Set();
  const files = [...truthOf(folder).values()].filter((text) => text.startsWith('file '));
  return new Set(files.map((text) => text.replace(/^file \d+ /, '')));
}

const contentOf = (text = '') =>
  text.startsWith('file ') ? text.replace(/^file \d+ /, '') : undefined;

/** The same, and for a link the place that it leads to. */
const placeOrContentOf = (text = '') => (text.startsWith('link to ') ? text : contentOf(text));

/** Git writes its index anew also when nothing is different in it for a person. */
function isSameIndex(project: string, ...versions: (string | undefined)[]): boolean {
  const [one, other] = versions.map((version) => {
    const content = contentOf(version);
    if (!content?.startsWith('DIRC')) return undefined;
    const file = join(newFolder('index'), 'index');
    writeFileSync(file, content, 'latin1');
    const env = { ...process.env, GIT_DIR: join(project, '.git'), GIT_INDEX_FILE: file };
    const args = ['ls-files', '-s', '-v', '-z'];
    return spawnSync('git', args, { cwd: project, env }).stdout.toString('latin1');
  });
  return one !== undefined && one === other;
}

async function live(seed: number): Promise<void> {
  const r = random(seed);
  const world = newWorld();
  const deeds: string[] = [];
  const act = (count: number, isAllowed: (name: string) => boolean) => {
    for (let i = 0; i < count; i++) {
      const name = r.pick(Object.keys(DEEDS).filter(isAllowed));
      deeds.push(name);
      try {
        DEEDS[name]?.(world, r);
      } catch {
        // Not everything is possible everywhere.
      }
    }
  };
  act(r.whole(6), (name) => !NOT_BEFORE.has(name));
  deeds.push('|');

  const { project } = world;
  const old = `${project}-old`;
  const outside = () =>
    [world.elsewhere, world.remote, world.trees, ...(existsSync(old) ? [old] : [])].map(truthOf);
  const before = truthOf(project);
  let after: Truth = new Map();
  const isIgnored = rulesOf(world, before, () => after);
  let around: Truth[] = [];
  // When this is not so, nobody may wait for what comes after it. The waits of a run are minutes and hours.
  let breaks: (why: unknown) => void = () => undefined;
  const broken = new Promise<never>((_, reject) => {
    breaks = reject;
  });
  broken.catch(() => undefined);
  const session = () => {
    try {
      act(1 + r.whole(7), () => true);
      after = truthOf(project);
      around = outside();
    } catch (error) {
      breaks(error);
      throw error;
    }
  };
  // A newer Git does not accept all links that it made as names of branches itself.
  const accepts = () =>
    spawnSync('git', ['fsck', '--connectivity-only', '--no-reflogs'], { cwd: project }).status ===
    0;
  const isAccepted = accepts();

  let folder = join(newFolder('run'), 'sessions');
  const step = { purpose: 'review', prompt: 'x', folder: project, readOnly: true };
  const way = r.pick(['ordinary', 'ordinary', 'interrupted', 'held', 'both']);
  const isInterrupted = way === 'interrupted' || way === 'both';
  const about = () => `seed ${seed}, ${way}: ${deeds.join(', ')}`;
  try {
    // At some point, nothing can be changed in the project any more, such as when the program ends there.
    let left = way === 'held' || way === 'both' ? r.whole(12) : Infinity;
    const isHeld = (path: Buffer) => path.includes(project.slice(-30)) && --left < 0;
    holds.add(isHeld);
    let result: StepResult | undefined;
    if (isInterrupted) {
      const reached = new Promise<void>((resolve) => {
        const hangs = acting(async () => {
          session();
          resolve();
          await new Promise(() => undefined);
        });
        const ended = (how: unknown) => {
          breaks(new Error('The step ended before its session did.', { cause: how }));
        };
        new Run({ agent: hangs, folder, clock: new TestClock() }).step(step).then(ended, ended);
      });
      await Promise.race([reached, broken]);
      folder = asAfterACrash(folder);
    } else
      result = await Promise.race([new Run({ agent: acting(session), folder }).step(step), broken]);
    // Until it is put back, every start goes on with that, and does not begin anything else.
    const next = () => new Run({ agent: acting(() => undefined), folder });
    const build = { ...step, purpose: 'build', readOnly: false };
    result ??= await next().step(build);
    // It can also be done all the same, when only something was held that was right already.
    if (left < 0 && result.outcome === 'paused') {
      expect(needsOf(result, folder).message, about()).toMatch(/could not be put back|Nobody can/);
      holds.delete(isHeld);
      result = await next().step(build);
    }
    holds.delete(isHeld);

    // Only another folder in its place is a reason to stop. Then nothing at all is touched.
    if (result.outcome === 'paused') {
      expect(needsOf(result, folder).message, about()).toContain('another one is in its place');
      expect(deeds, about()).toContain('another project');
      expect(truthOf(project), about()).toEqual(after);
      expect(outside(), about()).toEqual(around);
      return;
    }
    const [first] = next().record.sessions;
    expect(first?.setAside?.length ?? 0, about()).toBeLessThanOrEqual(1);
    expect(first?.setAside?.[0]?.isOpen, about()).toBeUndefined();
    const setAside = first?.setAside?.[0]?.what ?? [];

    const final = truthOf(project);
    const mine = (truth: Truth) =>
      new Map([...truth].filter(([path]) => before.has(path) && !isIgnored(path)));
    expect(mine(final), about()).toEqual(mine(before));
    expect(outside(), about()).toEqual(around);
    for (const [path, text] of final) {
      if (before.has(path)) continue;
      // Only what is ignored can be new, with the folders around it.
      const isAllowed = isIgnored(path) || isAround(path, [...final.keys()].filter(isIgnored));
      expect(isAllowed, `${about()} left ${path}: ${text.slice(0, 50)}`).toBe(true);
      expect(text, about()).toBe(after.get(path));
    }
    // Nobody changes what was ignored before, whatever the session did with the rules.
    for (const path of before.keys())
      if (isIgnored(path))
        expect(placeOrContentOf(final.get(path)), `${about()}: ${path}`).toBe(
          placeOrContentOf(after.get(path)),
        );

    const kept = allKept(join(folder, '001-review-set-aside-1'));
    const told = new Set(setAside.map((name) => name.replace(/^\.?\/$|\/$/, '')));
    const different = [...new Set([...before.keys(), ...after.keys()])].filter(
      (path) => before.get(path) !== after.get(path),
    );
    // A store of Git has one name for everything in it.
    const storeOf = (path: string) => /^(.*\/objects)\//.exec(shown(path))?.[1] ?? '';
    for (const path of different) {
      const isTold =
        told.has(shown(path)) || isAround(shown(path), told) || told.has(storeOf(path));
      const text = after.get(path);
      // New files in a place that Git ignores can go or stay. If they go, they are kept too.
      const isSame = isIgnored(path)
        ? placeOrContentOf(final.get(path)) === placeOrContentOf(text)
        : isSameIndex(project, before.get(path), text);
      if (isSame) continue;
      const holdsNew = text?.startsWith('folder') && final.get(path) === text;
      expect(isTold || holdsNew, `${about()} did not tell ${path}`).toBe(true);
      const content = contentOf(text);
      if (content !== undefined && content !== contentOf(before.get(path)))
        expect(kept.has(content), `${about()} did not keep ${path}`).toBe(true);
    }
    for (const name of told) {
      const path = Buffer.from(name).toString('latin1');
      // A name with other bytes cannot be read back from the result.
      if (name.includes('\ufffd')) continue;
      const isDifferent = different.some((one) => one === path || storeOf(one) === name);
      expect(isDifferent, `${about()} blamed ${name}`).toBe(true);
    }
    expect(readdirSync(folder).filter((name) => /^(before|running)/.test(name))).toEqual([]);
    if (isAccepted) git(project, 'fsck', '--connectivity-only', '--no-reflogs');
    git(project, 'log', '--all');
    const again = await new Run({ agent: acting(() => undefined), folder }).step({
      ...step,
      purpose: 'again',
    });
    expect(again, about()).toMatchObject({ setAside: [], stays: [] });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('seed'))
      error.message = `${about()}\n${error.message}`;
    throw error;
  } finally {
    // So that the folders can be removed after the tests.
    for (const one of [project, old].filter((path) => !windows && existsSync(path)))
      spawnSync('chmod', ['-R', 'u+rwx', one]);
  }
}

/** For longer runs by hand: how many, and where to begin. */
const COUNT = Number(process.env.LIVES ?? 12);
const FIRST = Number(process.env.SEED ?? Math.floor(Math.random() * 1e9));

/** Who says for which files that nobody can change them now. */
const holds = new Set<(path: Buffer) => boolean>();

beforeAll(() => {
  for (const name of ['remove', 'make', 'setMode'] as const) {
    // eslint-disable-next-line @typescript-eslint/unbound-method -- It is called with its object below.
    const real = Folder.prototype[name] as (...all: unknown[]) => void;
    vi.spyOn(Folder.prototype, name).mockImplementation(function (this: Folder, ...all: unknown[]) {
      if ([...holds].some((isHeld) => isHeld(this.at('')))) throw new Error('Somebody holds it.');
      real.apply(this, all);
    });
  }
});
afterAll(() => {
  vi.restoreAllMocks();
});

describe('Read-only sessions cannot edit', () => {
  it.each(Array.from({ length: 3 }, (_, i) => i))(
    'whatever a session does, and in whatever order (part %i)',
    async (part) => {
      for (let i = part; i < COUNT; i += 3) await live(FIRST + i);
    },
  );

  it('and the test sees when something is different', () => {
    const { project } = newWorld();
    const before = truthOf(project);
    expect(readFileSync(join(project, '.git/HEAD'), 'utf8')).toContain('main');
    git(project, 'remote', 'set-head', 'origin', '--auto');
    expect([...truthOf(project).keys()].filter((path) => !before.has(path))).toEqual(
      expect.arrayContaining(['.git/refs/remotes/origin/HEAD']),
    );
  });
});
