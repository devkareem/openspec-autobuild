import { expect, it } from 'vitest';
import type { ShownPlan } from './index.js';
import { planAsText } from './index.js';
import { inWords } from './approval.js';

const approved = '2026-01-05T10:00:00.000Z';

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
    { name: 'lint', command: 'npm run lint', minutes: 1, erasesData: false, beside: [] },
    {
      ...{ name: 'tests', command: 'npm run reset && npm test', minutes: 20, seconds: 90 },
      ...{ erasesData: true, beside: ['lint'] },
    },
  ],
  limits: { hours: 72, dollars: 1, reviews: 8, check_rounds: 5, silent_minutes: 50 },
  protection: 'rules',
  ...{ files: ['.env'], values: ['DATABASE_URL'], secrets: ['DATABASE_URL'] },
  notPassedOn: { files: ['.env.local'], folders: ['dist/'], values: ['SHOP_TOKEN'] },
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
  lint: npm run lint (at most 1 minute)
  tests: npm run reset && npm test (at most 20 minutes, took 90 seconds, ERASES DATA, can run beside lint)
Limits: 72 hours, 1 dollar, 8 reviews for a change, 5 rounds for failed checks, 50 minutes without a sign of life
Protection: rules
Ignored files that a run gets: .env
Variables that a run gets: DATABASE_URL
Variables that are never shown: DATABASE_URL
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
