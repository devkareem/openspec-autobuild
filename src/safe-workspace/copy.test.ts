import { execSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { branches, copyOf, finish, newProject, nothing } from '../../test/copies.js';
import { commitAll, git, newFolder, photograph, put, root } from '../../test/helpers.js';
import { asProblem, Problem } from '../messages/index.js';
import { runFolderOf } from '../run-folder/index.js';
import { bringBack, findCopy, makeCopy, removeCopy } from './index.js';

const windows = process.platform === 'win32';

// Some people call the first remote of all their clones like this. Every copy here has to work with it. The other
// ones are only for files that a project names, and there Git fails to write them, as Git LFS does without a content.
Object.assign(process.env, {
  GIT_CONFIG_COUNT: '4',
  ...{ GIT_CONFIG_KEY_0: 'clone.defaultRemoteName', GIT_CONFIG_VALUE_0: 'upstream' },
  ...{ GIT_CONFIG_KEY_1: 'filter.missing.clean', GIT_CONFIG_VALUE_1: 'cat' },
  ...{ GIT_CONFIG_KEY_2: 'filter.missing.smudge', GIT_CONFIG_VALUE_2: 'false' },
  ...{ GIT_CONFIG_KEY_3: 'filter.missing.required', GIT_CONFIG_VALUE_3: 'true' },
});

describe('The run has its own copy', () => {
  it('The person goes on working', async () => {
    const project = newProject({ 'src/b.txt': 'b\n' });
    git(project, 'branch', 'idea');
    put(join(project, 'a.txt'), 'in the stash\n');
    git(project, 'stash', '--quiet');
    const before = photograph(project);
    const { copy, isNew, leftOut } = await makeCopy({ project, agreed: nothing });
    expect({ isNew, leftOut }).toEqual({ isNew: true, leftOut: [] });
    expect(photograph(project)).toEqual(before);
    expect(dirname(copy.folder)).toBe(runFolderOf(project));
    expect(basename(copy.folder)).toMatch(/^work-[0-9a-f]{4}$/);
    expect(readFileSync(join(copy.workIn, 'src/b.txt'), 'utf8')).toBe('b\n');
    expect(git(copy.folder, 'status', '--porcelain')).toBe('');

    // Both go on, and nobody notices the other one.
    put(join(copy.workIn, 'a.txt'), 'of the run\n');
    const copied = photograph(copy.folder);
    put(join(project, 'a.txt'), 'of the person\n');
    git(project, 'commit', '--quiet', '-am', 'mine');
    git(project, 'checkout', '--quiet', 'idea');
    expect(photograph(copy.folder)).toEqual(copied);
    const mine = photograph(project);
    finish(copy, 'add-login');
    expect(photograph(project)).toEqual(mine);
  });

  it('Work that is not committed', async () => {
    const project = newProject({ 'gone.txt': 'x\n', '.gitignore': '*.log\n' });
    put(join(project, 'a.txt'), 'edited\n');
    put(join(project, 'new ü.txt'), 'new\n');
    put(join(project, 'openspec/changes/add-maps/proposal.md'), 'new\n');
    put(join(project, 'run.log'), 'ignored\n');
    rmSync(join(project, 'gone.txt'));
    const before = photograph(project);
    const { copy, leftOut } = await makeCopy({ project, agreed: nothing });
    // What a person has planned comes first, because without it nothing is built.
    expect(leftOut).toEqual(['openspec/', 'a.txt', 'gone.txt', 'new ü.txt']);
    expect(photograph(project)).toEqual(before);
    expect(readdirSync(copy.workIn).sort()).toEqual(['.git', '.gitignore', 'a.txt', 'gone.txt']);
    expect(readFileSync(join(copy.workIn, 'a.txt'), 'utf8')).toBe('one\n');
  });

  it('and nothing in it leads back to the person, or has more than the last commit', async () => {
    const project = newProject();
    put(join(project, 'secret.txt'), 'a secret\n');
    git(project, 'add', '-A');
    const secret = git(project, 'rev-parse', ':secret.txt').trim();
    git(project, 'stash', '--quiet');
    git(project, 'branch', 'idea');
    const { folder } = await copyOf(project);
    expect(git(folder, 'config', 'clone.defaultRemoteName')).toBe('upstream\n');
    expect(git(folder, 'remote')).toBe('');
    expect(branches(folder)).not.toContain('idea');
    expect(() => git(folder, 'cat-file', '-e', secret)).toThrow();
    // The path as Windows and as Git write it, and in the logs of Git too.
    const paths = [project, project.replaceAll('\\', '/'), project.replaceAll('\\', '\\\\')];
    const files = readdirSync(join(folder, '.git'), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name));
    expect(files.length).toBeGreaterThan(5);
    for (const file of files)
      for (const path of paths) expect(readFileSync(file, 'latin1'), file).not.toContain(path);
  });

  it('with the author and the ends of lines that count in the project', async () => {
    const project = newProject();
    git(project, 'config', 'core.autocrlf', 'true');
    git(project, 'config', 'user.email', 'work@example.com');
    git(project, 'config', 'user.name', 'At Work');
    const { workIn, folder } = await copyOf(project);
    expect(readFileSync(join(workIn, 'a.txt'), 'utf8')).toBe('one\r\n');
    expect(git(folder, 'status', '--porcelain')).toBe('');
    expect(git(folder, 'config', '--local', 'user.email')).toBe('work@example.com\n');
    expect(git(folder, 'config', '--local', 'user.name')).toBe('At Work\n');
  });

  it('also of a worktree, of a commit without a branch, and of a part of a repository', async () => {
    const project = newProject({ 'apps/web/index.txt': 'web\n' });
    const tree = join(newFolder(), 'tree');
    git(project, 'worktree', 'add', '--quiet', tree, '-b', 'side');
    put(join(tree, 'side.txt'), 'side\n');
    git(tree, 'add', '-A');
    git(tree, 'commit', '--quiet', '-m', 'side');
    const ofTree = await copyOf(tree);
    expect(existsSync(join(ofTree.workIn, 'side.txt'))).toBe(true);
    expect(await bringBack(ofTree)).toEqual({ isUpToDate: true });

    git(project, 'checkout', '--quiet', '--detach');
    const web = await copyOf(join(project, 'apps/web'));
    expect(web.workIn).toBe(join(web.folder, 'apps', 'web'));
    expect(readdirSync(web.workIn)).toEqual(['index.txt']);
    finish(web, 'add-page');
    expect(await bringBack(web)).toEqual({ isUpToDate: true });
    expect(git(project, 'show', `${web.branch}:apps/web/add-page.txt`)).toBe('add-page\n');
  });

  it('of a repository that has only its newest commits', async () => {
    const whole = newProject();
    for (const name of ['two', 'three']) {
      put(join(whole, `${name}.txt`), name);
      commitAll(whole);
    }
    const project = join(newFolder(), 'shallow');
    git(whole, 'clone', '--quiet', '--no-local', '--depth=1', whole, project);
    const copy = await copyOf(project);
    const commit = finish(copy, 'add-login');
    expect(await bringBack(copy)).toEqual({ isUpToDate: true });
    expect(git(project, 'rev-parse', copy.branch)).toBe(commit);
    expect(await removeCopy(project)).toMatchObject({ folder: copy.folder });
  });

  it('in another place when the person wants that, and only once', async () => {
    const project = newProject();
    const folder = join(newFolder(), 'drive ü & 100%', 'copy');
    const { copy } = await makeCopy({ project, agreed: nothing, folder });
    expect(dirname(copy.folder)).toBe(folder);
    expect(await makeCopy({ project, agreed: nothing, folder })).toMatchObject({ isNew: false });
    const again = await makeCopy({ project, agreed: nothing });
    expect(again).toEqual({ copy, isNew: false, leftOut: [], isBehind: false, different: [] });
    await expect(makeCopy({ project, agreed: nothing, folder: newFolder() })).rejects.toThrow(
      /has a copy for a run already/,
    );
    mkdirSync(join(project, 'openspec/changes'), { recursive: true });
    expect(findCopy(join(project, 'openspec', 'changes'))).toEqual(copy);
  });

  it('and not where it would do harm', async () => {
    const project = newProject();
    const inside = join(project, 'sub', 'copy');
    await expect(makeCopy({ project, agreed: nothing, folder: inside })).rejects.toThrow(
      /is inside of your repository/,
    );
    const empty = newFolder();
    git(empty, 'init', '--quiet');
    await expect(copyOf(empty)).rejects.toThrow(/Git has no commit for the project/);
    expect(readdirSync(project).sort()).toEqual(['.git', 'a.txt']);
    expect(findCopy(project)).toBeUndefined();
  });

  it('and not on a disk without room for it', async () => {
    const GB = 1024 ** 3;
    const project = newProject({ 'large.txt': 'x'.repeat(200_000) });
    const withRoom = (free: number) => makeCopy({ project, agreed: nothing, freeIn: () => free });
    await expect(withRoom(GB + 190_000)).rejects.toThrow(
      /The copy needs 0\.0 GB, and only 1\.0 GB are free/,
    );
    expect(readdirSync(runFolderOf(project))).toEqual(['run.db']);
    expect(await withRoom(GB + 300_000)).toMatchObject({ isNew: true });
  });

  it('and nothing beside it is touched, in whatever folder it is made', async () => {
    const project = newProject();
    const folder = newFolder('drive');
    for (const name of ['mine.txt', 'work/mine.txt', 'work-part/mine.txt', 'work.old/mine.txt'])
      put(join(folder, name), 'mine\n');
    const inside = () => Object.entries(photograph(folder)).filter(([path]) => path !== folder);
    const before = inside();
    const { copy } = await makeCopy({ project, agreed: nothing, folder });
    expect(dirname(copy.folder)).toBe(folder);
    expect(await removeCopy(project)).toEqual({ folder: copy.folder });
    expect(inside()).toEqual(before);
  });

  it('and the folder around it belongs to the person again when they have deleted it', async () => {
    const project = newProject();
    const folder = newFolder('drive');
    const { copy } = await makeCopy({ project, agreed: nothing, folder });
    rmSync(folder, { recursive: true });
    put(join(folder, 'thesis.txt'), 'mine\n');
    await expect(copyOf(project)).rejects.toThrow(/is not there\./);
    // Nobody can tell this from a drive that is not connected. So the person says it.
    const problem = await removeCopy(project).catch(asProblem);
    const [, note = ''] =
      /delete this file too, and it is forgotten: (.+)$/.exec((problem as Problem).next) ?? [];
    expect(note).toBe(join(runFolderOf(project), 'copy.json'));
    rmSync(note);
    expect(await removeCopy(project)).toBeUndefined();
    expect((await copyOf(project)).folder).not.toBe(copy.folder);
    expect(readdirSync(folder)).toEqual(['thesis.txt']);
  });

  it('and one in the folder of another project has its own', async () => {
    const outer = newProject({ 'openspec/config.yaml': 'schema: spec-driven\n' });
    const inner = join(outer, 'ignored/inner');
    put(join(inner, 'openspec/config.yaml'), 'schema: spec-driven\n');
    commitAll(inner);
    const ofOuter = await copyOf(outer);
    expect(findCopy(join(outer, 'ignored'))).toEqual(ofOuter);
    // Whoever cleans up in the inner one never means the outer one.
    expect(await removeCopy(join(inner, 'openspec'))).toBeUndefined();
    const ofInner = await copyOf(inner);
    expect(await removeCopy(inner)).toEqual({ folder: ofInner.folder });
    expect(await removeCopy(inner)).toBeUndefined();
    expect(findCopy(outer)).toEqual(ofOuter);
  });

  it('and a place that cannot be used is said in words', async () => {
    const project = newProject();
    const file = join(newFolder(), 'a.txt');
    put(file, 'mine\n');
    const drive = ['Q', 'X', 'Y', 'Z', 'W', 'V']
      .map((letter) => `${letter}:\\`)
      .find((one) => !existsSync(one));
    for (const folder of [
      file,
      join(file, 'copy'),
      ...(windows && drive ? [`${drive}copy`] : []),
    ]) {
      const problem = await makeCopy({ project, agreed: nothing, folder }).catch(asProblem);
      if (!(problem instanceof Problem)) throw new Error('There is a copy.');
      expect(problem.message).toMatch(/^The copy cannot be made in /);
      expect(problem.next).toMatch(/^Choose a folder on a drive that is there/);
    }
    expect(readFileSync(file, 'utf8')).toBe('mine\n');
    expect(findCopy(project)).toBeUndefined();
  });

  it('and when Git cannot make it, the advice leads to the project', async () => {
    const project = newProject({ '.gitattributes': '*.png filter=missing\n', 'a.png': 'x\n' });
    const problem = await copyOf(project).catch(asProblem);
    if (!(problem instanceof Problem)) throw new Error('There is a copy.');
    expect(problem.message).toMatch(/^Git cannot make a copy of .*: .*(filter|a\.png)/);
    expect(problem.message).toContain(project);
    const [, command = ''] = /try again: (git clone .+)$/.exec(problem.next) ?? [];
    // The person sees the same there.
    expect(() => execSync(command, { cwd: newFolder(), stdio: 'pipe' })).toThrow(/a\.png/);
    expect(readdirSync(runFolderOf(project))).toEqual(['run.db']);
  });

  it('and says what an older copy does not have', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    put(join(project, 'openspec/changes/add-maps/tasks.md'), 'planned later\n');
    git(project, 'add', '-A');
    git(project, 'commit', '--quiet', '-m', 'plan more');
    put(join(project, 'late.txt'), 'late\n');
    expect(await makeCopy({ project, agreed: nothing })).toEqual({
      ...{ copy, isNew: false, isBehind: true, leftOut: ['late.txt'], different: [] },
    });
    // The results of the run are commits that the copy has.
    git(project, 'reset', '--quiet', '--hard', 'HEAD~1');
    finish(copy, 'add-login');
    await bringBack(copy);
    git(project, 'merge', '--quiet', copy.branch);
    expect(await makeCopy({ project, agreed: nothing })).toMatchObject({ isBehind: false });
  });

  it('of a repository in which old contents are missing', async () => {
    const whole = newProject();
    for (const text of ['two\n', 'three\n']) {
      put(join(whole, 'a.txt'), text);
      git(whole, 'commit', '--quiet', '-am', text);
    }
    git(whole, 'config', 'uploadpack.allowFilter', 'true');
    const project = join(newFolder(), 'partial');
    git(whole, 'clone', '--quiet', '--filter=blob:none', pathToFileURL(whole).href, project);
    expect(git(project, 'rev-list', '--objects', '--missing=print', '--all')).toMatch(/^\?/m);
    const copy = await copyOf(project);
    expect(readFileSync(join(copy.workIn, 'a.txt'), 'utf8')).toBe('three\n');
    const commit = finish(copy, 'add-login');
    expect(await bringBack(copy)).toEqual({ isUpToDate: true });
    expect(git(project, 'rev-parse', copy.branch)).toBe(commit);
    expect(await removeCopy(project)).toMatchObject({ folder: copy.folder });
  });

  it('as a whole or not at all, also when the program ends in the middle', async () => {
    const project = newProject({ '.gitignore': '.env\n' });
    put(join(project, '.env'), 'KEY=1\n');
    const place = newFolder('drive');
    const inPlace = () => readdirSync(place);
    /**
     * Another program that ends as soon as the copy has the agreed file, and before it is noted as complete.
     * Git only reads at that time. Outside of Windows, it goes on after the program that had started it.
     */
    const breakOff = async () => {
      const program = `
        import { existsSync, readdirSync } from 'node:fs';
        import { makeCopy } from ${JSON.stringify(pathToFileURL(join(root, 'dist/safe-workspace/index.js')).href)};
        const [project, folder] = process.argv.slice(1);
        const has = (name) => existsSync(folder + '/' + name + '/.env');
        setInterval(() => readdirSync(folder).some(has) && process.exit(3), 1);
        await makeCopy({ project, folder, agreed: { files: ['.env'], values: [] } });`;
      const args = ['--input-type=module', '-e', program, project, place];
      const child = spawn(process.execPath, args, { stdio: 'inherit' });
      expect(await once(child, 'exit')).toEqual([3, null]);
      expect(inPlace()).toEqual([expect.stringMatching(/^work-[0-9a-f]{4}-part$/)]);
      expect(findCopy(project)).toBeUndefined();
    };
    await breakOff();
    const [part = ''] = inPlace();
    const folder = join(place, part.replace(/-part$/, ''));
    expect(await removeCopy(project)).toEqual({ folder });
    expect(inPlace()).toEqual([]);
    await breakOff();
    // The next start also stops, for a reason of its own, and that is no copy that is gone.
    const wrong = { project, agreed: { files: ['.env.local'], values: [] } };
    for (let i = 0; i < 2; i++) await expect(makeCopy(wrong)).rejects.toThrow(/\.env\.local/);
    const copy = await copyOf(project);
    expect(inPlace()).toEqual([]);
    expect(readdirSync(runFolderOf(project)).sort()).toEqual([
      ...['copy.json', 'run.db', basename(copy.folder)],
    ]);

    // Somebody has deleted it. What was finished is not built a second time without a word.
    renameSync(copy.folder, join(newFolder(), 'away'));
    await expect(copyOf(project)).rejects.toThrow(/is not there\./);
    expect(await removeCopy(project)).toEqual({ folder: copy.folder, wasGone: true });
    expect(existsSync((await copyOf(project)).folder)).toBe(true);
  });

  it('and two starts at the same time make only one', async () => {
    const project = newProject();
    const all = await Promise.allSettled(
      [0, 1, 2].map(() => makeCopy({ project, agreed: nothing })),
    );
    const made = all.flatMap((one) => (one.status === 'fulfilled' ? [one.value] : []));
    const copy = findCopy(project);
    if (!copy) throw new Error('There is no copy.');
    expect(made.filter(({ isNew }) => isNew)).toHaveLength(1);
    // Whoever comes later gets the same one, or is told to wait.
    for (const one of made) expect(one.copy).toEqual(copy);
    for (const one of all)
      if (one.status === 'rejected')
        expect(String(one.reason)).toContain('Another program makes or removes the copy');
    expect(git(copy.folder, 'status', '--porcelain')).toBe('');
  });
});
