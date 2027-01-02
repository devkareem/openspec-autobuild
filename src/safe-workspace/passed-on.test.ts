import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { claude, claudeStandIn } from '../../test/claude-code.js';
import { withShell } from '../../test/copies.js';
import { commitAll, git, newFolder, photograph, put, start } from '../../test/helpers.js';
import { computer, editPlan, planned, planIn } from '../../test/planned.js';
import { claudeCode, Run } from '../agent-sessions/index.js';
import type { ShownPlan } from '../build-plan/index.js';
import { asProblem } from '../messages/index.js';
import {
  environment,
  environmentOfProject,
  findCopy,
  makeCopy,
  notPassedOn,
  removedAsText,
  type Made,
} from './index.js';

/** A project with files that Git ignores. */
function withIgnored(rules: string, files: Record<string, string>): string {
  const project = newFolder();
  put(join(project, '.gitignore'), rules);
  commitAll(project);
  for (const [name, text] of Object.entries(files)) put(join(project, name), text);
  return project;
}

describe('Only agreed files and values are passed on', () => {
  it('A project with a settings file', async () => {
    const project = planned({ 'add-login': {} });
    writeFileSync(join(project, '.gitignore'), 'node_modules/\n.env*\n*.log\n');
    git(project, 'commit', '--quiet', '-am', 'ignore more');
    put(join(project, '.env'), 'KEY=from the person\n');
    put(join(project, '.env.local'), 'OTHER=1\n');
    put(join(project, 'debug.log'), 'x\n');
    const path = withShell(computer().path);
    const run = (folder: string, ...args: string[]) => start(folder, args, path);
    const files = '  Does your project need one of them? Then write its name into "files"';

    // It asks for the file by its name, and without a yes the copy does not get it.
    const { out } = await run(project, 'plan');
    expect(out).toContain(
      `Files that Git ignores and that a run does not get: .env, .env.local, debug.log\n${files} in openspec/autobuild.yaml.\n`,
    );
    git(project, 'add', '-A');
    git(project, 'commit', '--quiet', '-m', 'plan');
    expect((await run(project, 'copy')).err).toMatch(/^Nobody has approved the plan/);
    expect(findCopy(project)).toBeUndefined();
    const { workIn } = (await makeCopy({ project, agreed: { files: [], values: [] } })).copy;
    expect(existsSync(join(workIn, 'openspec/changes/add-login/tasks.md'))).toBe(true);
    expect(existsSync(join(workIn, '.env'))).toBe(false);

    // The person writes its name into the plan and approves that.
    editPlan(project, 'builder: Claude Code\n', 'builder: Claude Code\nfiles: [.env]\n');
    const shown = JSON.parse((await run(project, 'plan', '--json')).out) as ShownPlan;
    expect(shown.notPassedOn.files).toEqual(['.env.local', 'debug.log']);
    await run(project, 'approve', shown.approval.code ?? '');
    const made = JSON.parse((await run(project, 'copy', '--json')).out) as Made;
    expect(made).toMatchObject({ isNew: false, copy: { files: ['.env'] } });
    expect(readFileSync(join(workIn, '.env'), 'utf8')).toBe('KEY=from the person\n');
    expect(existsSync(join(workIn, '.env.local'))).toBe(false);
    expect(existsSync(join(workIn, 'debug.log'))).toBe(false);
    expect(git(workIn, 'status', '--porcelain')).toBe('');
    expect(planIn(project)).not.toContain('from the person');

    // The same for a person, with what the copy does not have.
    put(join(project, 'late.txt'), 'late\n');
    const { out: words } = await run(project, 'copy');
    for (const line of [
      `The run has its own copy already, and goes on with it: ${made.copy.folder}`,
      `It was made from your commit ${git(workIn, 'rev-parse', 'HEAD').slice(0, 7)}.`,
      'so the copy does not have them as they are now: openspec/autobuild.yaml, late.txt',
      'Ignored files that the run gets: .env',
      'Files that Git ignores and that a run does not get: .env.local, debug.log',
    ])
      expect(words).toContain(line);
    // The program cannot find it from a folder with another name, so it says where the copy is.
    renameSync(project, `${project} renamed`);
    const { out: renamed } = await run(`${project} renamed`, 'clean');
    expect(renamed).toContain(
      `But there is one in ${made.copy.folder}, and its project is not in ${project} any more.`,
    );
    renameSync(`${project} renamed`, project);

    // Nobody needs the plan or OpenSpec to clean up.
    expect(await run(join(project, 'openspec'), 'clean')).toEqual({
      ...{ code: 0, err: '' },
      out: `${removedAsText({ folder: made.copy.folder })}\n`,
    });
    expect(existsSync(made.copy.folder)).toBe(false);
    const { out: none } = await run(project, 'clean', '--json');
    expect(JSON.parse(none)).toMatchObject({ version: 1, removed: null });
  });

  it('and a session sees only the variables that the person agreed to', async () => {
    const play = [[...claude.init(), ...claude.result({ result: 'Done.' })]];
    const more = { DATABASE_URL: 'of-the-database', SHOP_TOKEN: 'of-the-shop', LANG: 'C' };
    const { env, received } = claudeStandIn({ calls: play, env: more });
    const agent = claudeCode({ env: environment(['DATABASE_URL'], env) });
    const run = new Run({ agent, folder: join(newFolder('run'), 'sessions') });
    await run.step({ purpose: 'build', prompt: 'Build it.', folder: newFolder() });
    const names = Object.keys(received()[0]?.env ?? {}).map((name) => name.toUpperCase());
    expect(received()[0]?.env).toMatchObject({ DATABASE_URL: 'of-the-database', LANG: 'C' });
    expect(names).toContain('PATH');
    expect(names).not.toContain('SHOP_TOKEN');
    // The tests themselves set this one.
    expect(Object.keys(env)).toContain('AUTOBUILD_TEST_FOLDER');
    expect(names).not.toContain('AUTOBUILD_TEST_FOLDER');
  });

  it('with the variables that every program and the agent needs, and no others', () => {
    const always = {
      ...{
        PATH: '/bin',
        HOME: '/home/me',
        SystemRoot: 'C:\\Windows',
        'ProgramFiles(x86)': 'C:\\P',
      },
      ...{
        TMPDIR: '/tmp',
        LC_ALL: 'C',
        CLAUDE_CONFIG_DIR: '/c',
        CODEX_HOME: '/x',
        DO_NOT_TRACK: '1',
      },
    };
    const others = { GH_TOKEN: 'a', SSH_AUTH_SOCK: 'b', MY_PATH: 'c', OPENAI_API_KEY: 'd' };
    expect(environment([], { ...always, ...others })).toEqual(always);
    expect(environment(['GH_TOKEN'], { ...always, ...others })).toEqual({
      ...always,
      GH_TOKEN: 'a',
    });
    const sameName = environment(['gh_token'], others);
    expect(sameName).toEqual(process.platform === 'win32' ? { GH_TOKEN: 'a' } : {});
  });

  it('and a command of the project gets nothing of an agent, unless the person names it', () => {
    const system = { PATH: '/bin', HOME: '/home/me', LC_ALL: 'C' };
    const names = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN'];
    const more = ['CODEX_API_KEY', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'CLAUDECODE', 'GH_TOKEN'];
    const all = {
      ...system,
      ...Object.fromEntries([...names, ...more].map((name) => [name, 'a'])),
    };
    expect(environmentOfProject([], all)).toEqual(system);
    expect(environmentOfProject(['CODEX_API_KEY'], all)).toEqual({ ...system, CODEX_API_KEY: 'a' });
  });

  it('and everything that is left out has a name in the question', async () => {
    const project = withIgnored('*.key\nbuild/\n.env\n', {
      ...{ 'z.key': '1', '.env': '2', 'certs/a b.key': '3', 'build/out.txt': '4' },
      ...{ 'app/.env': '5', 'app/main.txt': '6', 'new.txt': '7' },
    });
    const env = { PATH: '/bin', B: '1', A: '2', C: '3' };
    const agreed = { files: ['./z.key'], values: ['C'] };
    expect(await notPassedOn(project, agreed, env)).toEqual({
      files: ['.env', 'app/.env', 'certs/a b.key'],
      folders: ['build/'],
      values: ['A', 'B'],
    });
  });

  it('and a file is never committed, whatever the rules of the copy are', async () => {
    // The rule for the second one is not committed yet, and the copy does not have it.
    const project = withIgnored('.env\n', { '.env': '1\n', 'keys [1]/a+b.pem': '2\n' });
    put(join(project, '.gitignore'), '.env\n*.pem\n');
    const files = ['.env', 'keys [1]/a+b.pem'];
    const before = photograph(project);
    const { copy } = await makeCopy({ project, agreed: { files, values: [] } });
    expect(photograph(project)).toEqual(before);
    for (const [i, file] of files.entries())
      expect(readFileSync(join(copy.workIn, file), 'utf8')).toBe(`${i + 1}\n`);
    git(copy.folder, 'add', '-A');
    expect(git(copy.folder, 'status', '--porcelain')).toBe('');
    // A later yes adds one.
    put(join(project, 'late.pem'), '3\n');
    const agreed = { files: ['late.pem', ...files], values: ['DATABASE_URL'] };
    await makeCopy({ project, agreed });
    expect(readFileSync(join(copy.workIn, 'late.pem'), 'utf8')).toBe('3\n');
    expect(findCopy(project)).toMatchObject(agreed);
    expect(git(copy.folder, 'status', '--porcelain')).toBe('');
  });

  it('and a yes that is taken back stops it until the person has deleted the file', async () => {
    const project = withIgnored('*.json\n', { 'local.json': '1\n', 'other.json': '2\n' });
    const make = (...files: string[]) => makeCopy({ project, agreed: { files, values: [] } });
    const { copy } = await make('local.json', 'other.json');
    const inCopy = join(copy.workIn, 'local.json');
    // A session has changed it, and nobody else has that.
    put(inCopy, 'of the session\n');
    const problem = await make('other.json').catch(asProblem);
    expect(problem).toMatchObject({
      message:
        'The plan does not name local.json any more, and the copy of the run still has that.',
      next: expect.stringContaining(`Delete it in ${copy.workIn}`) as string,
    });
    expect(readFileSync(inCopy, 'utf8')).toBe('of the session\n');
    expect(findCopy(project)).toEqual(copy);
    // Or a session has even committed it. The program does not delete what belongs to the results.
    git(copy.folder, 'add', '--force', 'local.json');
    git(copy.folder, 'commit', '--quiet', '-m', 'with a setting');
    await expect(make('other.json')).rejects.toThrow(/still has that\.$/);
    expect(git(copy.folder, 'status', '--porcelain')).toBe('');
    rmSync(inCopy);
    expect((await make('other.json')).copy.files).toEqual(['other.json']);
    expect(existsSync(join(copy.workIn, 'other.json'))).toBe(true);
  });

  it.each([
    ['settings.json', /as an ignored one, but Git does not ignore it/],
    ['config', /should get config, but that is a folder/],
    ['packages', /should get packages, but that is a folder/],
    ['.git/config', /as an ignored one, but Git does not ignore it/],
  ])(
    'and a wrong name stops a copy that is there too, and harms nothing: %s',
    async (name, why) => {
      const project = withIgnored('packages/\n', { 'packages/a.js': '1\n' });
      for (const file of ['settings.json', 'config/a.json'])
        put(join(project, file), 'committed\n');
      commitAll(project);
      const make = (...files: string[]) => makeCopy({ project, agreed: { files, values: [] } });
      const { copy } = await make();
      put(join(copy.workIn, 'settings.json'), 'of the session\n');
      put(join(copy.workIn, 'packages/b.js'), 'installed\n');
      const before = photograph(copy.folder);
      await expect(make(name)).rejects.toThrow(why);
      // The person corrects the plan, and the run goes on.
      expect(await make()).toMatchObject({ copy, isNew: false });
      expect(Object.keys(photograph(copy.folder))).toEqual(Object.keys(before));
      expect(readFileSync(join(copy.workIn, 'settings.json'), 'utf8')).toBe('of the session\n');
    },
  );

  it('and another way to write its name is no other file', async () => {
    const project = withIgnored('.env\n*.key\n', { '.env': '1\n', 'config/a.key': '2\n' });
    const make = (...files: string[]) => makeCopy({ project, agreed: { files, values: [] } });
    const { copy } = await make('./.env', 'config//a.key');
    expect(copy.files).toEqual(['.env', 'config/a.key']);
    const windows = process.platform === 'win32';
    const again = await make('.env', windows ? 'config\\a.key' : './config/a.key', './.env');
    expect(again.copy).toEqual(copy);
    for (const file of copy.files) expect(existsSync(join(copy.workIn, file)), file).toBe(true);
    // Windows and macOS do not tell these apart, and on Linux it is a file that is not there.
    const other = make('.ENV', 'config/a.key');
    if (process.platform === 'linux')
      await expect(other).rejects.toThrow(/the file \.ENV, but it is/);
    else
      expect(await other).toMatchObject({
        copy: { files: ['.ENV', 'config/a.key'] },
        different: [],
      });
    expect(readFileSync(join(copy.workIn, '.env'), 'utf8')).toBe('1\n');
    const agreed = { files: process.platform === 'linux' ? ['.env'] : ['.ENV'], values: [] };
    expect((await notPassedOn(project, agreed)).files).toEqual(['config/a.key']);
  });

  it('and a file that is different now is named, and nobody loses a change', async () => {
    const project = withIgnored('.env\n', { '.env': 'KEY=wrong\n' });
    const agreed = { files: ['.env'], values: [] };
    const { copy } = await makeCopy({ project, agreed });
    put(join(project, '.env'), 'KEY=right\n');
    expect(await makeCopy({ project, agreed })).toMatchObject({ different: ['.env'] });
    const inCopy = join(copy.workIn, '.env');
    expect(readFileSync(inCopy, 'utf8')).toBe('KEY=wrong\n');
    // The person does what it says.
    rmSync(inCopy);
    mkdirSync(inCopy);
    expect(await makeCopy({ project, agreed })).toMatchObject({ different: ['.env'] });
    rmSync(inCopy, { recursive: true });
    expect(await makeCopy({ project, agreed })).toMatchObject({ different: [] });
    expect(readFileSync(inCopy, 'utf8')).toBe('KEY=right\n');
    expect(git(copy.folder, 'status', '--porcelain')).toBe('');
  });

  it.each([
    ['gone.key', /the file gone\.key, but it is not in/],
    ['build', /get build, but that is a folder/],
    ['new.txt', /get the file new\.txt as an ignored one, but Git does not ignore it/],
    ['.gitignore', /but Git does not ignore it/],
  ])('and a wrong name stops it before there is a copy: %s', async (file, why) => {
    const project = withIgnored('*.key\nbuild/\n', { 'build/out.txt': '1', 'new.txt': '2' });
    const agreed = { files: [file], values: [] };
    await expect(makeCopy({ project, agreed })).rejects.toThrow(why);
    expect(findCopy(project)).toBeUndefined();
  });
});
