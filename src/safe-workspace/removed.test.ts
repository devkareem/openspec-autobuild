import { spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { branches, copyOf, finish, newProject, nothing, refusal } from '../../test/copies.js';
import { soon, TestClock } from '../../test/clock.js';
import { asAfterACrash, git, newFolder, photograph, put } from '../../test/helpers.js';
import { scripted } from '../../test/planned.js';
import { spokeAs, stillRunning } from '../../test/running.js';
import { Run } from '../agent-sessions/index.js';
import { runFolderOf } from '../run-folder/index.js';
import { asProblem } from '../messages/index.js';
import {
  bringBack,
  copiesWithoutProject,
  findCopy,
  makeCopy,
  removeCopy,
  removedAsText,
} from './index.js';

const windows = process.platform === 'win32';

describe('The copy can be removed', () => {
  it('Cleaning up', async () => {
    const project = newProject({ '.gitignore': 'node_modules/\n.env\n' });
    put(join(project, '.env'), 'KEY=1\n');
    const { copy } = await makeCopy({ project, agreed: { files: ['.env'], values: [] } });
    const script = scripted([
      { start: 'server' },
      { write: { 'login.txt': 'login\n' } },
      { end: { text: 'Done.' } },
    ]);
    const run = new Run({ agent: script.agent, folder: copy.record });
    const step = { purpose: 'build add-login', prompt: 'Build it.', folder: copy.workIn };
    expect(await run.step(step)).toMatchObject({ outcome: 'done' });
    finish(copy, 'add-login');
    await bringBack(copy);
    // Packages are in most copies, with links that lead to other folders.
    const outside = newFolder('outside');
    put(join(outside, 'mine.txt'), 'mine\n');
    mkdirSync(join(copy.workIn, 'node_modules'));
    symlinkSync(outside, join(copy.workIn, 'node_modules/linked'), 'junction');

    const before = branches(project);
    expect(await removeCopy(join(project, '.git'))).toEqual({
      ...{ folder: copy.folder, branch: copy.branch, record: copy.record },
    });
    expect(readdirSync(runFolderOf(project)).sort()).toEqual([copy.branch, 'run.db']);
    expect(await stillRunning(script.script, 'server')).toBe(false);
    expect(branches(project)).toBe(before);
    expect(git(project, 'show', `${copy.branch}:login.txt`)).toBe('login\n');
    expect(readdirSync(copy.record)).toEqual(
      expect.arrayContaining(['001-build-add-login.log', 'sessions.json', 'sessions.txt']),
    );
    expect(readdirSync(outside)).toEqual(['mine.txt']);
    expect(await removeCopy(project)).toBeUndefined();
  });

  it('with what an interrupted session has left running', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    const { agent, script } = scripted([{ start: 'server' }, { waitFor: 'the end' }]);
    // The program that runs the session is the test itself. So this is what is on the disk when that one ends.
    const clock = new TestClock();
    const live = join(newFolder('run'), 'sessions');
    const run = new Run({ agent, folder: live, clock });
    const step = run.step({ purpose: 'build', prompt: 'Build it.', folder: copy.workIn });
    const { pid: server } = await spokeAs(script, 'server');
    while (!(await run.programs()).some(({ pid }) => pid === server)) await soon();
    // The next beat writes that down, and it is over when somebody waits for another one.
    await clock.pass(5000);
    await clock.pass(0);
    renameSync(asAfterACrash(live), copy.record);
    expect(await stillRunning(script, 'server')).toBe(true);
    expect(await removeCopy(project)).toMatchObject({ folder: copy.folder, record: copy.record });
    expect(await stillRunning(script, 'server')).toBe(false);
    expect(await stillRunning(script, 'agent 1')).toBe(false);
    expect(await step).toMatchObject({ outcome: 'failed' });
  });

  it('and the next run begins with a record of its own', async () => {
    const project = newProject();
    const first = await copyOf(project);
    const { agent, received } = scripted(
      [{ end: { failure: 'no money', reason: 'Nothing is left.', cost: 3 } }],
      [{ end: { text: 'Done.' } }],
    );
    const step = { purpose: 'build add-login', prompt: 'Build it.' };
    const old = new Run({ agent, folder: first.record });
    expect(await old.step({ ...step, folder: first.workIn })).toMatchObject({ outcome: 'paused' });
    await removeCopy(project);
    const second = await copyOf(project);
    const run = new Run({ agent, folder: second.record });
    expect(await run.step({ ...step, folder: second.workIn })).toMatchObject({ outcome: 'done' });
    expect(received()[1]).toMatchObject({ prompt: 'Build it.' });
    expect(received()[1]).not.toHaveProperty('sessionId');
    expect(run.cost).toBe(0);
  });

  it('not while its drive is not there', async () => {
    const project = newProject();
    const drive = newFolder('drive');
    const { copy } = await makeCopy({ project, agreed: nothing, folder: join(drive, 'builds') });
    put(join(copy.workIn, 'half.txt'), 'half\n');
    renameSync(drive, `${drive} elsewhere`);
    const problem = await removeCopy(project).catch(asProblem);
    expect(problem).toMatchObject({
      message: `The copy of the run in ${copy.folder} is not there.`,
      next: expect.stringMatching(
        /^If it is on a drive that is not connected, connect it/,
      ) as string,
    });
    await expect(copyOf(project)).rejects.toThrow(/is not there\./);
    // On Linux, the folder in which a drive appears stays there without it.
    mkdirSync(join(drive, 'builds'), { recursive: true });
    await expect(removeCopy(project)).rejects.toThrow(/is not there\./);
    await expect(copyOf(project)).rejects.toThrow(/is not there\./);
    rmSync(drive, { recursive: true });
    renameSync(`${drive} elsewhere`, drive);
    await expect(removeCopy(project)).rejects.toThrow(/not committed: half\.txt\./);
  });

  it('by hand when the project is gone for good', async () => {
    const [project, other] = [newProject(), newProject()];
    const copy = await copyOf(project);
    rmSync(project, { recursive: true });
    const { message, next } = await refusal(copy.workIn);
    expect(message).toContain(`your project is not in ${project} any more`);
    expect(next).toContain(`delete the folder ${copy.folder} yourself.`);
    expect(copiesWithoutProject()).toContainEqual(copy);
    // The person deletes it, as it says, and then nobody speaks of it again.
    rmSync(copy.folder, { recursive: true });
    expect(await removeCopy(other)).toBeUndefined();
    expect(copiesWithoutProject()).not.toContainEqual(copy);
  });

  it('from inside of it too, and a renamed project is named', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    renameSync(project, `${project} renamed`);
    expect(await removeCopy(`${project} renamed`)).toBeUndefined();
    expect(copiesWithoutProject()).toContainEqual(copy);
    expect(removedAsText(undefined, [copy])).toContain(
      `But there is one in ${copy.folder}, and its project is not in ${project} any more.`,
    );
    renameSync(`${project} renamed`, project);
    expect(copiesWithoutProject()).not.toContainEqual(copy);
    expect(await removeCopy(join(copy.workIn, 'openspec'))).toEqual({ folder: copy.folder });
  });

  it('not while the run is going on', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    const { agent, script } = scripted([{ waitFor: 'the end' }, { end: { text: 'Done.' } }]);
    const run = new Run({ agent, folder: copy.record });
    const step = run.step({ purpose: 'build', prompt: 'Build it.', folder: copy.workIn });
    await spokeAs(script, 'agent 1');
    await expect(removeCopy(project)).rejects.toThrow(/already going on in another program/);
    writeFileSync(join(script, 'the end.sign'), '\n');
    expect(await step).toMatchObject({ outcome: 'done' });
    expect(await removeCopy(project)).toMatchObject({ folder: copy.folder });
  });

  it.each(['stands in it', 'has a file of it open'])(
    'not while a program %s, and then everything is there still',
    async (how) => {
      const project = newProject({ 'src/b.txt': 'b\n' });
      const copy = await copyOf(project);
      const stands = how === 'stands in it';
      const open = stands ? '' : 'require("node:fs").openSync(process.argv[1], "a");';
      const wait = `${open} process.stdin.resume(); process.stdin.on("end", () => process.exit()); console.log(1)`;
      const user = spawn(process.execPath, ['-e', wait, join(copy.workIn, 'src/b.txt')], {
        cwd: stands ? join(copy.workIn, 'src') : newFolder(),
      });
      await once(user.stdout, 'data');
      const before = Object.keys(photograph(copy.folder));
      const { message, next } = await refusal(project);
      expect(message).toMatch(/cannot be removed now, because a program uses it: /);
      // Windows does not say which one it is.
      if (!windows) expect(message).toMatch(new RegExp(`: \\S+ \\(${user.pid ?? 0}\\)$`));
      expect(next).toMatch(/^Close what you have open there.* Nothing was removed\.$/);
      expect(Object.keys(photograph(copy.folder))).toEqual(before);
      expect(findCopy(project)).toEqual(copy);
      user.stdin.end();
      await once(user, 'exit');
      expect(await removeCopy(project)).toMatchObject({ folder: copy.folder });
    },
  );

  it('and is looked at where nobody can save anything in it any more', async () => {
    const project = newProject({ '.gitattributes': 'a.txt filter=looks\n' });
    const copy = await copyOf(project);
    const seen = join(newFolder(), 'seen.txt');
    const inShell = (path: string) => `'${path.replaceAll('\\', '/')}'`;
    // Git starts this while the program asks for open files. So it is somebody who wants to save one just then.
    // And what takes long is over by then, such as bringing back what Git LFS keeps.
    const id = 'ef'.repeat(32);
    put(join(copy.folder, '.git/lfs/objects/ef/ef', id), 'a picture\n');
    const picture = inShell(join(project, '.git/lfs/objects/ef/ef', id));
    const save = `if echo late > ${inShell(join(copy.folder, 'late.txt'))}; then echo saved; elif [ -e ${picture} ]; then echo refused; else echo early; fi >> ${inShell(seen)} 2> /dev/null; cat`;
    git(copy.folder, 'config', 'filter.looks.clean', save);
    utimesSync(join(copy.folder, 'a.txt'), 1, 1);
    expect(await removeCopy(project)).toEqual({ folder: copy.folder });
    expect(readFileSync(seen, 'utf8')).toMatch(/^(refused\n)+$/);
    expect(existsSync(copy.folder)).toBe(false);
  });

  it('not with a file that a program saves while it waits for that one', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    // An editor that is closed after a moment. However slow the computer is, it has saved the file before that.
    const save = `setTimeout(() => require('node:fs').writeFileSync('notes.txt', 'late'), 3000); console.log(1)`;
    const editor = spawn(process.execPath, ['-e', save], { cwd: copy.workIn });
    await once(editor.stdout, 'data');
    const closed = once(editor, 'exit');
    const { message } = await refusal(project);
    expect(message).toMatch(
      /files that are not committed: notes\.txt\.$|because a program uses it/,
    );
    await closed;
    expect(readFileSync(join(copy.workIn, 'notes.txt'), 'utf8')).toBe('late');
  });

  it('and gets its name back when the program ends while it looks', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    put(join(copy.workIn, 'half.txt'), 'half\n');
    const isHeld = () => {
      renameSync(copy.folder, `${copy.folder}-held`);
    };
    isHeld();
    expect(await makeCopy({ project, agreed: nothing })).toMatchObject({ copy, isNew: false });
    isHeld();
    expect((await refusal(project)).message).toMatch(/not committed: half\.txt\.$/);
    // Somebody has saved a file where the copy was, and with that made the folder anew.
    isHeld();
    put(join(copy.folder, 'late.txt'), 'late\n');
    const { message, next } = await refusal(project);
    expect(message).toContain(`The copy of the run is in ${copy.folder}-held now`);
    expect(next).toContain(`If there is another folder ${copy.folder} now`);
    rmSync(copy.folder, { recursive: true });
    expect((await refusal(project)).message).toMatch(/not committed: half\.txt\.$/);
    expect(readFileSync(join(copy.workIn, 'half.txt'), 'utf8')).toBe('half\n');
  });

  it.runIf(!windows)('with folders in which nobody may write', async () => {
    const project = newProject({ '.gitignore': 'packages/\n' });
    const copy = await copyOf(project);
    const locked = join(copy.workIn, 'packages/one');
    put(join(locked, 'deep/index.js'), 'x\n');
    for (const folder of [join(locked, 'deep'), locked]) chmodSync(folder, 0o555);
    expect(await removeCopy(project)).toEqual({ folder: copy.folder });
    expect(readdirSync(runFolderOf(project))).toEqual(['run.db']);
  });

  it.each(['', 'null', '{"version":1}'])('not when its note is damaged: "%s"', async (text) => {
    const project = newProject();
    const copy = await copyOf(project);
    const note = join(runFolderOf(project), 'copy.json');
    writeFileSync(note, text);
    mkdirSync(join(project, 'src'));
    const problem = await refusal(join(project, 'src'));
    expect(problem.message).toContain(`cannot be read, so nobody knows where the copy is: ${note}`);
    expect(problem.next).toContain(`Look for a folder called work-… in ${runFolderOf(project)}`);
    expect(await copyOf(project).catch(asProblem)).toEqual(problem);
    // The person does what it says.
    rmSync(copy.folder, { recursive: true });
    rmSync(note);
    expect((await copyOf(project)).folder).not.toBe(copy.folder);
  });

  it.runIf(windows)('and says so when only the note about it is left', async () => {
    const project = newProject();
    const copy = await copyOf(project);
    const note = join(runFolderOf(project), 'copy.json');
    const hold = `$f = [IO.File]::Open('${note}', 'Open', 'Read', 'Read'); 'held'; [Console]::In.ReadLine()`;
    const holder = spawn('powershell.exe', ['-NoProfile', '-Command', hold]);
    await once(holder.stdout, 'data');
    const problem = await removeCopy(project).catch(asProblem);
    holder.stdin.end('\n');
    await once(holder, 'exit');
    expect(problem).toMatchObject({
      message: expect.stringMatching(/^The copy of the run is gone, but the note/) as string,
      next: expect.stringContaining(`delete this file yourself: ${note}`) as string,
    });
    expect(await removeCopy(project)).toEqual({ folder: copy.folder, wasGone: true });
  });
});
