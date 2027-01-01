import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  copyOf,
  finish,
  follow,
  newProject,
  newRepository,
  nothing,
  refusal,
  stopIn,
  withSubmodule,
} from '../../test/copies.js';
import { git, newFolder, put } from '../../test/helpers.js';
import { runFolderOf } from '../run-folder/index.js';
import { bringBack, makeCopy, removeCopy } from './index.js';

// What keeps a copy is in kept.test.ts.

// What some people have in their own settings. They sign their commits, and want to see that in each log. They let Git
// keep all names in its newer form, in which most of what is in progress is no file any more. And with the last two,
// each repository has files of Git that look as if something was in progress.
const settings = join(newFolder('home'), 'gitconfig');
put(
  settings,
  `[maintenance]\n\tauto = false
[log]\n\tshowSignature = true
[init]\n\tdefaultRefFormat = reftable
[rerere]\n\tenabled = true
[core]\n\tsplitIndex = true\n`,
);
process.env.GIT_CONFIG_GLOBAL = settings;

describe('The copy can be removed', () => {
  it('More than a plain copy', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    newRepository(join(copy.workIn, 'web'));
    const first = await refusal(project);
    expect(first.message).toBe(
      `The copy in ${copy.folder} stays, because it can hold work that is nowhere else: another repository in web; files that are not committed: web/.`,
    );
    expect(first.next).toBe(
      `Take what you need out of the copy. When nobody needs anything there any more, delete the folder ${copy.folder} yourself, and clean up again.`,
    );
    rmSync(join(copy.workIn, 'web'), { recursive: true });

    // Now the person begins anew, and their only commit is nowhere but in the copy.
    rmSync(join(project, '.git'), { recursive: true });
    git(project, 'init', '--quiet', '-b', 'main');
    const second = await refusal(project);
    expect(second.message).toContain(
      `nowhere else: your repository does not have the commit that the run began with, ${copy.start.slice(0, 7)}; commits that no branch of yours has: "start".`,
    );
    expect(second.next).toContain(`delete the folder ${copy.folder} yourself`);
    expect(existsSync(join(copy.workIn, 'a.txt'))).toBe(true);
    follow(second.next, project);
    expect(await removeCopy(project)).toEqual({ folder: copy.folder });
    expect(git(project, 'branch', '--format=%(objectname)')).toBe(`${copy.start}\n`);
  });

  it('but not when the project is not there, or was cloned anew without the newest commits', async () => {
    const project = newProject();
    const store = newFolder('store');
    git(store, 'clone', '--quiet', '--bare', project, '.');
    put(join(project, 'mine.txt'), 'never pushed\n');
    git(project, 'add', '-A');
    git(project, 'commit', '--quiet', '-m', 'never pushed');
    const copy = await copyOf(project);
    rmSync(project, { recursive: true });
    const gone = await refusal(copy.workIn);
    expect(gone.message).toMatch(/nowhere else: your project is not in .* any more\.$/);
    expect(gone.message).toContain(project);
    expect(gone.next).toBe(
      `If you have renamed or moved your project, give it its old place for a moment, and clean up again. Take what you need out of the copy. When nobody needs anything there any more, delete the folder ${copy.folder} yourself.`,
    );
    // Only its folder is there again.
    mkdirSync(project);
    const empty = await refusal(project);
    expect(empty.message).toMatch(/^Nobody can tell if the copy .* in .*: not a git repository/);
    expect(empty.message).toContain(project);

    git(store, 'clone', '--quiet', store, project);
    const problem = await refusal(project);
    expect(problem.message).toMatch(/does not have the commit .*: "never pushed"\.$/);
    follow(problem.next, project);
    expect(git(project, 'log', '--branches', '--format=%s')).toContain('never pushed');
    expect(await removeCopy(project)).toEqual({ folder: copy.folder });
  });

  it('but not when the project has only the newest commits any more', async () => {
    const project = newProject();
    git(project, 'commit', '--quiet', '--allow-empty', '-m', 'newer');
    const copy = await copyOf(project);
    const whole = `${project} whole`;
    renameSync(project, whole);
    git(whole, 'clone', '--quiet', '--depth=1', pathToFileURL(whole).href, project);
    expect((await refusal(project)).message).toMatch(/: commits .* of yours has: "start"\.$/);
    git(project, 'fetch', '--quiet', '--unshallow');
    expect(await removeCopy(project)).toEqual({ folder: copy.folder });
  });

  it('but not when nobody can tell what is in it', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    const repository = join(copy.folder, '.git');
    put(join(copy.workIn, 'half.txt'), 'half\n');
    const staysWith = async (file: string) => {
      const { message, next } = await refusal(project);
      expect(message).toMatch(/^Nobody can tell if the copy/);
      expect(next).toContain(`delete the folder ${copy.folder} yourself, and clean up again.`);
      expect(existsSync(join(copy.workIn, file))).toBe(true);
    };
    renameSync(join(repository, 'HEAD'), join(repository, 'HEAD.bak'));
    await staysWith('half.txt');
    renameSync(join(repository, 'HEAD.bak'), join(repository, 'HEAD'));
    // Somebody has moved the repository away, to begin anew.
    renameSync(repository, `${repository}.bak`);
    await staysWith('half.txt');
    // Now there is one in a folder above, as some people have for their settings, and it ignores everything.
    const above = runFolderOf(project);
    put(join(above, '.gitignore'), '*\n');
    git(above, 'init', '--quiet');
    await staysWith('half.txt');
    // Or a new one in its place. The old one is another repository now.
    git(copy.folder, 'init', '--quiet');
    finish(copy, 'anew');
    expect((await refusal(project)).message).toMatch(
      /: another repository in \.git\.bak; .*: "anew: done"\.$/,
    );
    // Somebody has made the folder anew, and saves something there.
    rmSync(copy.folder, { recursive: true });
    put(join(copy.folder, 'rescued.txt'), 'rescued\n');
    await staysWith('rescued.txt');
  });

  it('when everything in it is finished, whatever Git has done before', async () => {
    const { lib, project } = withSubmodule();
    put(join(project, '.gitignore'), 'trees/\n*.log\nlinked\n');
    git(project, 'add', '-A');
    git(project, 'commit', '--quiet', '-m', 'ignore');
    git(project, 'tag', '-a', 'v1', '-m', 'of the person');
    git(project, 'tag', 'only-a-file', 'HEAD:a.txt');
    const copy = await copyOf(project);
    const { folder, workIn, branch } = copy;
    expect(existsSync(join(folder, '.git/reftable'))).toBe(false);
    expect(git(folder, 'tag')).toBe('only-a-file\nv1\n');
    // The tests start no such watcher, because it would go on after them.
    expect(git(folder, 'config', 'core.fsmonitor')).toBe('false\n');
    // The tests leave out the files that Git puts into each new repository. Here they are needed.
    const env = { ...process.env };
    delete env.GIT_TEMPLATE_DIR;
    const init = ['-c', 'init.defaultRefFormat=files', 'init', '--quiet'];
    execFileSync('git', init, { cwd: folder, env });
    expect(readdirSync(join(folder, '.git'))).toContain('description');

    /** Both have changed the same file, so Git stops, and the session goes on by itself. */
    const withConflict = (one: string, other: string, work: string[], next: string[]) => {
      git(folder, 'checkout', '--quiet', '-b', one);
      put(join(workIn, 'a.txt'), `in ${one}\n`);
      git(folder, 'commit', '--quiet', '-am', one);
      git(folder, 'checkout', '--quiet', branch);
      put(join(workIn, 'a.txt'), `in ${other}\n`);
      git(folder, 'commit', '--quiet', '-am', other);
      stopIn(folder, ...work);
      expect(git(folder, 'status', '--porcelain')).toMatch(/^(UU|AA) a\.txt$/m);
      put(join(workIn, 'a.txt'), `${one} and ${other}\n`);
      git(folder, 'add', '-A');
      git(folder, '-c', 'core.editor=true', ...next);
    };
    finish(copy, 'add-login');
    git(folder, 'commit', '--quiet', '--amend', '-m', 'better words');
    withConflict('one', 'two', ['merge', '--quiet', 'one'], ['commit', '--quiet', '--no-edit']);
    withConflict('three', 'four', ['cherry-pick', 'three'], ['cherry-pick', '--continue']);
    withConflict('five', 'six', ['rebase', '--quiet', 'five'], ['rebase', '--continue']);
    put(join(workIn, 'a.txt'), 'open\n');
    git(folder, 'stash', '--quiet');
    git(folder, 'stash', 'pop', '--quiet');
    git(folder, 'commit', '--quiet', '-am', 'from the stash');
    git(folder, 'worktree', 'add', '--quiet', '--detach', 'trees/try');
    git(folder, 'worktree', 'remove', 'trees/try');
    git(folder, 'branch', '-D', 'three');
    git(folder, 'gc', '--quiet');
    await bringBack(copy);

    // And what is no work: what Git ignores, and what is no file.
    put(join(workIn, 'ü/debug.log'), 'x\n');
    put(join(workIn, 'trees/packages/index.js'), 'x\n');
    mkdirSync(join(workIn, 'empty/one'), { recursive: true });
    symlinkSync(lib, join(workIn, 'linked'), 'junction');
    if (process.platform !== 'win32') execFileSync('mkfifo', [join(workIn, 'pipe')]);
    expect(await removeCopy(project)).toEqual({ folder, branch });
    expect(git(project, 'show', `${branch}:a.txt`)).toBe('open\n');
    expect(existsSync(join(lib, 'lib.txt'))).toBe(true);
  });

  it('after the command that it shows, which gets every commit, whatever names it', async () => {
    const project = newProject();
    const folder = newFolder("$HOME it's ü & 100%");
    const { copy } = await makeCopy({ project, agreed: nothing, folder });
    git(copy.folder, 'checkout', '--quiet', '-b', 'try');
    finish(copy, 'add-try');
    git(copy.folder, 'checkout', '--quiet', '--detach', copy.branch);
    finish(copy, 'loose');
    git(copy.folder, 'tag', 'v9');
    git(copy.folder, 'checkout', '--quiet', copy.branch);
    finish(copy, 'add-login');
    follow((await refusal(project)).next, project);
    expect(git(project, 'log', '--branches', '--format=%s').split('\n').sort()).toEqual([
      ...['', 'add-login: done', 'add-try: done', 'loose: done', 'start'],
    ]);
    // A tag of a session is none of the project.
    expect(git(project, 'tag')).toBe('');
    expect(await removeCopy(project)).toEqual({ folder: copy.folder });
  });

  it('and that command gets each stash too, before the person deletes the folder', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    for (const name of ['first', 'second']) {
      put(join(copy.workIn, 'a.txt'), `${name}\n`);
      git(copy.folder, 'stash', 'push', '--quiet', '-m', name);
    }
    const before = await refusal(project);
    expect(before.message).toContain(
      'nowhere else: 2 stashes; commits that no branch of yours has',
    );
    for (const name of ['first', 'second']) expect(before.message).toContain(`: ${name}"`);
    follow(before.next, project);
    const again = await refusal(project);
    expect(again.message).toMatch(/nowhere else: 2 stashes\.$/);
    expect(again.next).not.toContain('git fetch');
    const names = git(project, 'branch', '--list', '--format=%(refname:short)', '*-rest-*');
    const texts = names
      .trim()
      .split('\n')
      .map((name) => git(project, 'show', `${name}:a.txt`));
    expect(texts.sort()).toEqual(['first\n', 'second\n']);
  });

  it('but not when the person has deleted the branch with the results', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    finish(copy, 'add-login');
    await bringBack(copy);
    git(project, 'branch', '-D', copy.branch);
    expect((await refusal(project)).message).toMatch(/commits that no branch of yours has/);
    await bringBack(copy);
    // When it was merged, the branch itself is not needed any more.
    git(project, 'merge', '--quiet', '--no-ff', '-m', 'take it', copy.branch);
    git(project, 'branch', '-D', copy.branch);
    expect(await removeCopy(project)).toMatchObject({ folder: copy.folder });
  });

  it('also when the person has written the commit that it began with anew', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    git(project, 'commit', '--quiet', '--amend', '-m', 'better words');
    expect(await removeCopy(project)).toMatchObject({ folder: copy.folder });
  });

  it('and does not take a word about a signature for a commit', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    const key = join(newFolder('keys'), 'key');
    // Git knows where this program is, also on Windows.
    const make = `!ssh-keygen -q -t ed25519 -N '' -C test -f '${key.replaceAll('\\', '/')}'`;
    git(project, '-c', `alias.key=${make}`, 'key');
    const how = ['-c', 'gpg.format=ssh', '-c', `user.signingkey=${key}`];
    git(copy.folder, ...how, 'commit', '--quiet', '-S', '--allow-empty', '-m', 'signed');
    expect(git(copy.folder, 'log', '-1', '--format=%s')).not.toBe('signed\n');
    expect((await refusal(project)).message).toMatch(/of yours has: "signed"\.$/);
    await bringBack(copy);
    expect(await removeCopy(project)).toMatchObject({ folder: copy.folder });
  });
});
