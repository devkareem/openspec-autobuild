import { expect, it } from 'vitest';
import type { Copy } from './index.js';
import { madeAsText, removedAsText } from './index.js';

const copy: Copy = {
  ...{ version: 1, project: '/work/meals', folder: '/runs/a1/work', workIn: '/runs/a1/work' },
  ...{ record: '/runs/a1/run', branch: 'autobuild-2026-01-05', start: 'a1b2c3d4e5f6' },
  ...{ made: '2026-01-05T10:00:00.000Z', files: ['.env'], values: [] },
};
const open = { files: ['.env.local'], folders: ['node_modules/'], values: [] };

it('says where the copy is, and what it does not have', () => {
  const made = { copy, isNew: true, isBehind: false, different: [] };
  expect(madeAsText({ ...made, leftOut: ['openspec/', 'a\u001b[2J.txt'] }, open)).toBe(
    `The run has its own copy now: /runs/a1/work
Your files and branches stay as they are. Results come back as the branch autobuild-2026-01-05.
It was made from your commit a1b2c3d.
These files are not committed, so the copy does not have them as they are now: openspec/, a\ufffd[2J.txt
  Does the run need this? Then commit it, remove the copy with "openspec-autobuild clean", and make it again.
Ignored files that the run gets: .env
Variables that the run gets: nothing
Files that Git ignores and that a run does not get: .env.local
  Does your project need one of them? Then write its name into "files" in openspec/autobuild.yaml.
Folders that Git ignores and that a run does not get: node_modules/`,
  );
  const again = madeAsText(
    { ...made, isNew: false, isBehind: true, leftOut: [], different: ['.env'] },
    { ...open, files: [], folders: [] },
  );
  expect(again).toMatch(/^The run has its own copy already, and goes on with it: /);
  expect(again).not.toContain('not committed');
  expect(again).toContain(
    'from your commit a1b2c3d. It does not have your newer commits, also no change that you have planned in them.\n  Does the run need this? Then remove the copy',
  );
  expect(again).toContain(
    'These are not the same in the copy, because you or a session has changed them: .env\n  Should the run get yours? Then delete them in /runs/a1/work,',
  );
  const many = Array.from({ length: 52 }, (_, i) => `${i}`);
  const long = madeAsText({ ...made, leftOut: many }, { files: many, folders: [], values: many });
  expect(long).toContain('as they are now: 0, 1,');
  expect(long).toContain('48, 49, and 2 more\n');
  expect(long).toContain('49, and 2 more, which "openspec-autobuild plan --json" lists\n');
  // A person has to see the name of each variable, to know which one the project needs.
  expect(long).toContain('48, 49, 50, 51\n');
});

it('says what stays after the copy is removed', () => {
  const { folder, branch, record } = copy;
  expect(removedAsText({ folder, branch, record })).toBe(
    `The copy of the run is removed: /runs/a1/work
The results stay in your repository, on the branch autobuild-2026-01-05
The record and the logs of the sessions stay in /runs/a1/run`,
  );
  expect(removedAsText({ folder })).toBe('The copy of the run is removed: /runs/a1/work');
  expect(removedAsText({ folder, wasGone: true })).toBe(
    'The copy of the run was not there any more, and the program has forgotten it now: /runs/a1/work',
  );
  const nothing = 'There is nothing to clean up, because this project has no copy of a run.';
  expect(removedAsText(undefined)).toBe(nothing);
  expect(removedAsText(undefined, [copy])).toBe(`${nothing}
But there is one in /runs/a1/work, and its project is not in /work/meals any more.
  Have you renamed or moved your project? Then give it its old place for a moment, and clean up there.
  Have you deleted it? Then take what you need out of this folder, and delete it yourself.`);
});
