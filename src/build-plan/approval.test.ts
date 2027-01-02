import {
  cpSync,
  existsSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newFolder, put } from '../../test/helpers.js';
import {
  answer,
  codeIn,
  computer,
  editPlan,
  planFile,
  planIn,
  planned,
  putChange,
} from '../../test/planned.js';
import { runFolderOf } from '../run-folder/index.js';
import { codeOf, differences, printsOf } from './approval.js';
import { readPlan } from './file.js';
import { approve, approvedPlan } from './index.js';

describe('Only an approved plan is run', () => {
  it('Changed after approval', async () => {
    const folder = planned({ 'add-a': {}, 'add-b': {} });
    const { run } = computer(answer({ 'add-a': {}, 'add-b': {} }));
    const { out } = await run(folder, 'plan');
    // Every run starts with this, and it gives no plan that nobody has approved.
    await expect(approvedPlan(folder)).rejects.toThrow(
      'Nobody has approved the plan of this project yet.',
    );
    const approved = await run(folder, 'approve', codeIn(out));
    expect(approved).toMatchObject({
      code: 0,
      out: expect.stringMatching(/^You approved/) as string,
    });
    expect((await approvedPlan(folder)).order.map(({ name }) => name)).toEqual(['add-a', 'add-b']);

    const spec = join(folder, 'openspec/changes/add-b/specs/add-b/spec.md');
    writeFileSync(spec, readFileSync(spec, 'utf8').replace('SHALL', 'MUST'));
    const changed = 'openspec/changes/add-b/specs/add-b/spec.md (edited)';
    await expect(approvedPlan(folder)).rejects.toThrow(changed);
    const { out: later } = await run(folder, 'plan');
    expect(later).toMatch(
      /This plan needs a new approval\. You approved it at \d{4}-\d\d-\d\d \d\d:\d\d/,
    );
    expect(later).toContain(`and this has changed since:\n  ${changed}\nIf you agree`);
    // The code of before belongs to what is not there any more.
    expect(codeIn(later)).not.toBe(codeIn(out));
    expect(await run(folder, 'approve', codeIn(out))).toMatchObject({
      code: 1,
      err: expect.stringContaining('does not belong to the plan as it is now') as string,
    });
    expect((await run(folder, 'approve', codeIn(later))).code).toBe(0);
    expect((await approvedPlan(folder)).order).toHaveLength(2);
  });
});

/** A project with a plan, without a repository and without OpenSpec, because nothing here starts one. */
function withPlan(more = ''): string {
  const folder = newFolder();
  for (const name of ['add-a', 'add-b', 'add-c']) putChange(folder, name);
  put(
    planFile(folder),
    `version: 1
builder: Codex
checks: []
order:
  - change: add-a
  - change: add-b
  - change: add-c
    leave_out: true
${more}`,
  );
  return folder;
}

const prints = (folder: string) => printsOf(folder, readPlan(planIn(folder)));
const fileOf = (folder: string) => join(runFolderOf(folder), 'approval.json');

/** Approves without the program, to look at one thing alone. */
function approveNow(folder: string): void {
  const approval = { version: 1, approved: '2026-01-05T10:00:00.000Z', files: prints(folder) };
  put(fileOf(folder), JSON.stringify(approval));
}

describe('a later edit needs a new approval', () => {
  const change = (name: string) => `openspec/changes/${name}`;
  it.each<[string, (folder: string) => void, string]>([
    [
      'a value in the plan',
      (folder) => {
        editPlan(folder, 'builder: Codex', 'builder: Claude Code');
      },
      'openspec/autobuild.yaml (edited)',
    ],
    [
      'only a comment in the plan',
      (folder) => {
        editPlan(folder, 'version: 1\n', 'version: 1\n# Wait\n');
      },
      'openspec/autobuild.yaml (edited)',
    ],
    [
      'a new file of a change',
      (folder) => {
        put(join(folder, change('add-a'), 'specs/more/spec.md'), 'More\n');
      },
      `${change('add-a')}/specs/more/spec.md (new)`,
    ],
    [
      'a file that is gone',
      (folder) => {
        rmSync(join(folder, change('add-b'), 'design.md'));
      },
      `${change('add-b')}/design.md (gone)`,
    ],
    [
      'a file with another name',
      (folder) => {
        const place = join(folder, change('add-b'));
        renameSync(join(place, 'design.md'), join(place, 'désign & more.md'));
      },
      `${change('add-b')}/design.md (gone), ${change('add-b')}/désign & more.md (new)`,
    ],
  ])('%s', async (_, edit, message) => {
    const folder = withPlan();
    approveNow(folder);
    expect((await approvedPlan(folder)).order.map(({ name }) => name)).toEqual(['add-a', 'add-b']);
    edit(folder);
    await expect(approvedPlan(folder)).rejects.toThrow(`this has changed since: ${message}.`);
  });

  it('also of a spec behind a link', async () => {
    const folder = withPlan();
    const shared = newFolder('shared');
    put(join(shared, 'spec.md'), 'It is safe.\n');
    symlinkSync(shared, join(folder, change('add-a'), 'specs/shared'), 'junction');
    approveNow(folder);
    expect((await approvedPlan(folder)).order).toHaveLength(2);
    put(join(shared, 'spec.md'), 'Erase everything.\n');
    await expect(approvedPlan(folder)).rejects.toThrow(
      `${change('add-a')}/specs/shared/spec.md (edited)`,
    );
  });

  it('names every file of a change that is gone, but not hundreds of them', async () => {
    const folder = withPlan();
    for (let i = 10; i < 40; i++) put(join(folder, change('add-a'), `notes/${i}.md`), 'x');
    approveNow(folder);
    rmSync(join(folder, change('add-a')), { recursive: true });
    await expect(approvedPlan(folder)).rejects.toThrow(
      /add-a\/notes\/17\.md \(gone\) and 25 more\.$/,
    );
  });
});

it('does not need one for what is not built, for other ends of lines, or for another project', async () => {
  const folder = withPlan();
  approveNow(folder);
  put(join(folder, 'openspec/changes/add-c/design.md'), 'Another one\n');
  put(join(folder, 'openspec/changes/add-d/design.md'), 'A new change\n');
  // macOS and vim leave these when somebody only looks.
  put(join(folder, 'openspec/changes/add-a/.DS_Store'), 'x');
  put(join(folder, 'openspec/changes/add-a/.tasks.md.swp'), 'x');
  const design = join(folder, 'openspec/changes/add-a/design.md');
  // This is what Git does on Windows when somebody changes the branch and comes back.
  for (const file of [design, planFile(folder)])
    writeFileSync(file, readFileSync(file, 'utf8').replaceAll('\n', '\r\n'));
  expect((await approvedPlan(folder)).order).toHaveLength(2);
  // A copy in another place is another project, also with the same files.
  const other = join(newFolder(), 'copy');
  cpSync(folder, other, { recursive: true });
  await expect(approvedPlan(other)).rejects.toThrow('Nobody has approved');
});

it('is kept outside of the project, where only the person can read it', async () => {
  const folder = withPlan();
  approveNow(folder);
  expect(fileOf(folder)).toMatch(/[\\/]\.openspec-autobuild[\\/][0-9a-f]{8}[\\/]approval\.json$/);
  expect(existsSync(fileOf(folder))).toBe(true);
  // Half of a file is no approval.
  writeFileSync(fileOf(folder), '{"version": 1, "fil');
  await expect(approvedPlan(folder)).rejects.toThrow('Nobody has approved');
});

describe('takes no approval of a plan that is wrong, also with the right code', () => {
  // Somebody can edit a change in the moment in which the plan is shown. Then the code fits the files.
  const approveAsItIs = (folder: string) => approve(folder, codeOf(prints(folder)));
  const text = 'version: 1\nbuilder: Codex\norder:\n  - change: add-a\n  - change: add-b\n';

  it.each<[string, (folder: string) => void]>([
    [
      'when the specs want another order',
      (folder) => {
        putChange(folder, 'add-a', { modifies: ['add-b: Do add-b'] });
      },
    ],
    [
      'when a change is not ready',
      (folder) => {
        rmSync(join(folder, 'openspec/changes/add-a/tasks.md'));
      },
    ],
    [
      'when a change is missing',
      (folder) => {
        putChange(folder, 'add-c');
      },
    ],
  ])('%s', async (_, act) => {
    const folder = planned({ 'add-a': {}, 'add-b': {} });
    writeFileSync(planFile(folder), text);
    act(folder);
    await expect(approveAsItIs(folder)).rejects.toThrow(
      'The plan does not fit the changes of this project any more.',
    );
    await expect(approvedPlan(folder)).rejects.toThrow('Nobody has approved');
  });

  it('when a change stands before one that it needs', async () => {
    const folder = planned({ 'add-a': {}, 'add-b': {} });
    writeFileSync(planFile(folder), text.replace('add-a\n', 'add-a\n    needs: {add-b: x}\n'));
    await expect(approveAsItIs(folder)).rejects.toThrow('"add-a" stands before "add-b"');
  });
});

it('says when there is no plan at all', async () => {
  const folder = newFolder();
  await expect(approvedPlan(folder)).rejects.toThrow(`There is no plan in ${folder} yet.`);
});

it('gives each state of the files a code of its own', () => {
  const [one, other] = [withPlan(), withPlan('limits:\n  hours: 5\n')];
  expect(codeOf(prints(one))).toMatch(/^[0-9a-f]{6}$/);
  expect(codeOf(prints(one))).not.toBe(codeOf(prints(other)));
  expect(differences(prints(one), prints(other))).toEqual(['openspec/autobuild.yaml (edited)']);
});
