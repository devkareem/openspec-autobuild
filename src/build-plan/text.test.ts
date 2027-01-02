import { expect, it } from 'vitest';
import type { ShownPlan } from './index.js';
import { planAsText } from './index.js';
import { inWords } from './approval.js';

const approved = '2026-01-05T10:00:00.000Z';

const check = {
  ...{ minutes: 20, tests: false, prepares: false, beside: [], erasesData: false },
  ...{ repairFirst: false, leaveOut: false, try: true },
};

const plan: ShownPlan = {
  ...{ version: 1, project: '/work/meals', file: 'openspec/autobuild.yaml', builder: 'Codex' },
  news: [],
  finished: ['add-x', 'add-y'],
  order: [
    { change: 'add-a', state: 'built but not proven', needs: [] },
    { change: 'add-b', state: 'started', needs: [{ change: 'add-a', why: 'It uses\u001b[2J a.' }] },
  ],
  apart: [
    {
      ...{ change: 'add-c', state: 'ready', needs: [] },
      reasons: [{ message: 'You left it out.', next: 'Take "leave_out" out.' }],
    },
    {
      ...{ change: 'add-d', state: 'not ready', needs: [{ change: 'add-c', why: 'It uses c.' }] },
      reasons: [
        { message: 'One.\n\nTwo.', next: 'Correct it.' },
        { message: 'Three.', next: 'Correct it.' },
      ],
    },
  ],
  checks: [
    { ...check, name: 'lint', command: 'npm run lint', minutes: 1, prepares: true },
    {
      ...{ ...check, name: 'tests', command: 'npm run reset && npm test', seconds: 90 },
      ...{ tests: true, erasesData: true, erases: 'The database.', mayErase: 'yes-a1b2c3' },
      beside: ['lint'],
    },
    {
      ...{ ...check, name: 'types', command: 'tsc', seconds: 1, failed: 'It ended with code 2.' },
      repairFirst: true,
    },
    { ...check, name: 'e2e', command: 'npm run e2e', leaveOut: true },
  ],
  limits: { hours: 72, dollars: 1, reviews: 8, check_rounds: 5, silent_minutes: 50 },
  protection: 'rules',
  ...{ files: ['.env'], values: ['DATABASE_URL'], secrets: ['DATABASE_URL', 'PIM', 'PIN', 'X'] },
  secretsNotFound: ['PIM'],
  secretsUnclear: [
    { name: 'PIN', from: 'web.config', line: 3 },
    { name: 'PIN', from: 'DATABASE_URL' },
  ],
  notPassedOn: { files: ['.env.local'], folders: ['dist/'], values: ['SHOP_TOKEN'] },
  questions: [],
  notProven: ['Not proven, because "e2e" is left out: It works.'],
  answers: [{ question: 'Which currency?', answer: 'Euro' }],
  approval: { state: 'missing', code: 'a1b2c3' },
};

it('shows everything that a person approves', () => {
  expect(planAsText(plan)).toBe(`Project: /work/meals
Plan: openspec/autobuild.yaml
Builder: Codex

2 changes, built in this order:
  1. add-a (built already, and still to be checked)
  2. add-b (started already)
     needs add-a: It uses\ufffd[2J a.

Not built:
  -  add-c
     You left it out.
     Next: Take "leave_out" out.
  -  add-d
     needs add-c: It uses c.
     One.
     Two.
     Three.
     Next: Correct it.

Finished already: add-x, add-y

Checks:
  lint: npm run lint (prepares the others, at most 1 minute, NOT TRIED)
  tests: npm run reset && npm test (at most 20 minutes, can run beside lint, ERASES DATA, took 90 seconds)
  types: tsc (at most 20 minutes, FAILED after 1 second: It ended with code 2. The run repairs it before the first change)
You allowed "tests" in every run, although it erases data: The database.
Not proven, because "e2e" is left out: It works.
Limits: 72 hours, 1 dollar, 8 reviews for a change, 5 rounds for failed checks, 50 minutes without a sign of life
Protection: rules
Ignored files that a run gets: .env
Variables that a run gets: DATABASE_URL
Variables that are never shown: DATABASE_URL, X
Nobody can tell for certain what the value is in these places. Only what stands right behind the name is hidden, so look there yourself: PIN in web.config (line 3), PIN in DATABASE_URL
  It is certain when it is written as NAME=value without spaces, or as NAME="value". When only the name of something else stands there, write that one under "secrets" too.
No value was found for these names under "secrets", so nothing is hidden for them: PIM
  Are they right? Each one has to be a variable of this terminal, or stand in a file under "files" with its value.
Files that Git ignores and that a run does not get: .env.local
  Does your project need one of them? Then write its name into "files" in openspec/autobuild.yaml.
Folders that Git ignores and that a run does not get: dist/
Variables of this terminal that a run does not get: SHOP_TOKEN
  Does your project need one of them? Then write its name into "values" in openspec/autobuild.yaml.
Answers:
  Which currency? Euro

Nobody has approved this plan yet.
If you agree with all of it, approve it with: openspec-autobuild approve a1b2c3
If not, change the file and look at it again with: openspec-autobuild plan`);
});

it('says how it stands with the approval', () => {
  const lastOf = (approval: ShownPlan['approval'], order = plan.order) =>
    planAsText({ ...plan, order, approval })
      .split('\n\n')
      .at(-1);
  const at = inWords(approved);
  expect(at).toMatch(/^2026-01-0\d \d\d:\d\d$/);
  expect(lastOf({ state: 'valid', approved, code: 'a1b2c3' })).toBe(
    `Approved at ${at}, and nothing has changed since.`,
  );
  const question = {
    check: 'tests',
    command: 'npm test',
    message: 'It FAILS.',
    next: 'Repair it.',
  };
  const asked = planAsText({
    ...plan,
    questions: [question],
    approval: { state: 'valid', approved },
  });
  expect(asked).toMatch(
    /\n\n1 question about the checks\. .*\n {2}tests: npm test\n {5}It FAILS\.\n {5}Next: Repair it\.\n\n/,
  );
  // Nobody is told that an open question changes nothing.
  expect(asked.split('\n\n').at(-1)).toBe(
    `You approved this plan at ${at}, but there is a new question now.
You can approve it when the questions about the checks are answered.`,
  );
  const different = ['openspec/autobuild.yaml (edited)'];
  const outdated = { state: 'outdated', approved, different } as const;
  expect(lastOf({ ...outdated, code: 'a1b2c3' }, plan.order.slice(0, 1))).toBe(
    `This plan needs a new approval. You approved it at ${at}, and this has changed since:
  openspec/autobuild.yaml (edited)
If you agree with it, approve it with: openspec-autobuild approve a1b2c3
If not, change the file and look at it again with: openspec-autobuild plan`,
  );
  const nothing = planAsText({ ...plan, order: [], approval: { state: 'missing' } });
  expect(nothing).toContain('\nNo change can be built now.\n');
  expect(nothing).toMatch(/\nNothing can be built now, so there is nothing to approve\.$/);
});
