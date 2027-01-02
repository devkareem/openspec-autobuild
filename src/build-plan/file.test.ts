import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { root } from '../../test/helpers.js';
import { Problem } from '../messages/index.js';
import { closest } from './closest.js';
import { readPlan } from './file.js';

const known = {
  changes: ['add-weekly-plan', 'add-grocery-list', '2027'],
  finished: ['add-start'],
  builders: ['Claude Code', 'Codex'],
};

const HEAD = 'version: 1\nbuilder: Codex\n';
const ORDER = `${HEAD}order:\n  - change: add-weekly-plan\n`;
const CHECK = `${HEAD}checks:\n  - name: tests\n    command: npm test\n    minutes: 5\n`;

function problemIn(text: string): string {
  try {
    readPlan(text, known);
  } catch (error) {
    if (error instanceof Problem) return `${error.message} | ${error.next}`;
    throw error;
  }
  return 'It is fine.';
}

it.each([
  ['add-website-secnes', 'add-website-scenes'],
  ['add-websit', 'add-website'],
  ['add-map-routs', 'add-map-routes'],
  ['add-grocery', 'add-grocery-list'],
  ['MAP', 'add-map'],
])('takes %s for %s', (written, meant) => {
  const changes = ['add-map', 'add-website', 'add-website-scenes', 'add-map-routes'];
  expect(closest(written, [...changes, 'add-grocery-list'])).toBe(meant);
});

const check = {
  ...{ command: 'x', minutes: 1, tests: false, prepares: false, beside: [], erasesData: false },
  ...{ repairFirst: false, leaveOut: false, try: true },
};

it('reads every field', () => {
  const plan = readPlan(
    `${ORDER}  - change: 2027
    leave_out: true
  - change: add-grocery-list
    needs:
      add-weekly-plan: It takes the meals from there.
      add-start: It is finished.
not_ready:
  add-grocery-list: It waits.
checks:
  - {name: lint, command: npm run lint, minutes: 0.5, seconds: 12.5}
  - name: tests
    command: npm test -- --run "a b"
    from: package.json
    proves: It works.
    tests: true
    prepares: true
    minutes: 20
    erases_data: true
    beside: [lint]
    seconds: 3
    failed: It ended with code 1.
    repair_first: true
    try: false
  - {name: e2e, command: x, minutes: 1, erases_data: The shop., may_erase: yes-a1b2c3}
  - {name: old, command: x, minutes: 1, erases_data: false, leave_out: true}
  - {name: no, command: x, minutes: 1, may_erase: false}
limits:
  hours: 72
  dollars: 0.5
  silent_minutes: 50
  check_rounds: 5
  reviews: 8
  step_back_from: 3
  new_session_after: 5
protection: rules
files: [.env, config/local.json]
values: [DATABASE_URL]
secrets: [DATABASE_URL]
answers:
  - question: Which currency?
    answer: Euro
`,
    known,
  );
  expect(plan).toEqual({
    builder: 'Codex',
    order: [
      { name: 'add-weekly-plan', line: 4, needs: [], leaveOut: false },
      { name: '2027', line: 5, needs: [], leaveOut: true },
      {
        ...{ name: 'add-grocery-list', line: 7, leaveOut: false },
        needs: [
          { change: 'add-weekly-plan', why: 'It takes the meals from there.', line: 9 },
          { change: 'add-start', why: 'It is finished.', line: 10 },
        ],
      },
    ],
    notReady: { 'add-grocery-list': 'It waits.' },
    checks: [
      { ...check, name: 'lint', command: 'npm run lint', minutes: 0.5, seconds: 12.5 },
      {
        ...{ ...check, name: 'tests', command: 'npm test -- --run "a b"', minutes: 20 },
        ...{ from: 'package.json', proves: 'It works.', tests: true, prepares: true },
        ...{ erasesData: true, beside: ['lint'], seconds: 3, failed: 'It ended with code 1.' },
        ...{ repairFirst: true, try: false },
      },
      { ...check, name: 'e2e', erasesData: true, erases: 'The shop.', mayErase: 'yes-a1b2c3' },
      { ...check, name: 'old', leaveOut: true },
      // Nobody has to say no twice.
      { ...check, name: 'no', leaveOut: true },
    ],
    hasChecks: true,
    limits: {
      ...{ hours: 72, dollars: 0.5, silent_minutes: 50, check_rounds: 5, reviews: 8 },
      ...{ step_back_from: 3, new_session_after: 5 },
    },
    protection: 'rules',
    files: ['.env', 'config/local.json'],
    values: ['DATABASE_URL'],
    secrets: ['DATABASE_URL'],
    answers: [{ question: 'Which currency?', answer: 'Euro' }],
  });
});

it('takes a command that YAML joins to one line for one line', () => {
  const text = `${HEAD}checks:\n  - name: tests\n    command: >\n      npm run build &&\n      npm test\n    minutes: 5\n`;
  expect(readPlan(text).checks[0]?.command).toBe('npm run build && npm test');
});

it('takes a name with nothing behind it for no field at all', () => {
  const text = `\ufeff${HEAD}order:\nchecks:\nlimits:\nprotection:\nfiles:\nnot_ready:\n`;
  const plan = readPlan(text.replaceAll('\n', '\r\n'), known);
  expect(plan).toMatchObject({ order: [], checks: [], limits: {}, files: [], notReady: {} });
  // With a list that is empty, somebody says that there are none.
  expect([plan.hasChecks, readPlan(`${HEAD}checks: []\n`).hasChecks]).toEqual([false, true]);
});

describe('says what is wrong, where, and what to do', () => {
  it.each([
    [
      'a wrong name of a change',
      `${ORDER}  - change: add-grocery-lsit\n`,
      'Line 5 of openspec/autobuild.yaml: There is no change "add-grocery-lsit". | Did you mean "add-grocery-list"? Correct it.',
    ],
    [
      'a wrong name in a need',
      `${ORDER}    needs:\n      Add-Grocery: It takes it.\n`,
      'Line 6 of openspec/autobuild.yaml: There is no change "Add-Grocery". | Did you mean "add-grocery-list"?',
    ],
    [
      'a wrong builder',
      'version: 1\nbuilder: Claude\n',
      'Line 2 of openspec/autobuild.yaml: There is no builder "Claude". | Did you mean "Claude Code"?',
    ],
    [
      'a wrong field',
      `${HEAD}chekcs: []\n`,
      'Line 3 of openspec/autobuild.yaml: There is no field "chekcs". | Did you mean "checks"?',
    ],
    [
      'a wrong field below',
      `${CHECK}    comand: x\n`,
      'Line 7 of openspec/autobuild.yaml: There is no field "comand". | Did you mean "command"?',
    ],
    [
      'a wrong protection',
      `${HEAD}protection: sandbx\n`,
      'There is no protection "sandbx". | Did you mean "sandbox"?',
    ],
    [
      'a wrong name of a check',
      `${CHECK}    beside: [test]\n  - {name: lint, command: x, minutes: 1}\n`,
      'Line 7 of openspec/autobuild.yaml: There is no other check "test". | Did you mean "lint"?',
    ],
    [
      'no form',
      'builder: Codex\n',
      '"version" is missing. | Write it there, such as "version: 1".',
    ],
    [
      'no builder',
      'version: 1\n',
      '"builder" is missing. | Write it there, such as "builder: Claude Code".',
    ],
    [
      'no name of a change',
      `${ORDER}  - needs: {}\n`,
      'Line 5 of openspec/autobuild.yaml: "change" is missing.',
    ],
    [
      'no command',
      `${HEAD}checks:\n  - name: tests\n`,
      'Line 4 of openspec/autobuild.yaml: "command" is missing. | Write it there, such as "command: npm test".',
    ],
    [
      'no limit for a check',
      `${HEAD}checks:\n  - name: tests\n    command: npm test\n`,
      '"minutes" is missing. | Write it there, such as "minutes: 20".',
    ],
    [
      'no reason',
      `${ORDER}    needs:\n      add-grocery-list:\n`,
      'Line 6 of openspec/autobuild.yaml: Nothing says why "add-weekly-plan" needs "add-grocery-list".',
    ],
    ['no answer', `${HEAD}answers:\n  - question: Which?\n`, '"answer" is missing.'],
    [
      'a newer form',
      'version: 2\nbuilders: [a]\nbuilder: 5\n',
      'A newer openspec-autobuild wrote this plan. It has form 2, and this one knows only form 1. | Update openspec-autobuild',
    ],
    ['no number as the form', 'version: one\n', '"version" is not a whole number above zero.'],
    [
      'a change that is there twice',
      `${ORDER}  - change: add-weekly-plan\n`,
      'Line 5 of openspec/autobuild.yaml: "add-weekly-plan" is here a second time. The first one is in line 4.',
    ],
    [
      'a change that needs itself',
      `${ORDER}    needs: {add-weekly-plan: x}\n`,
      '"add-weekly-plan" cannot need itself.',
    ],
    [
      'two checks with one name',
      `${CHECK}  - {name: tests, command: x, minutes: 1}\n`,
      'There are two checks "tests".',
    ],
    [
      'a word for a number',
      `${HEAD}limits: {hours: many}\n`,
      '"hours" is not a number above zero.',
    ],
    ['zero', `${HEAD}limits: {dollars: 0}\n`, '"dollars" is not a number above zero.'],
    [
      'half a review',
      `${HEAD}limits: {reviews: 1.5}\n`,
      '"reviews" is not a whole number above zero.',
    ],
    [
      'another word for yes',
      `${ORDER}    leave_out: yes\n`,
      '"leave_out" is neither true nor false.',
    ],
    [
      'a no that is a text for YAML, and not the name of some data',
      `${CHECK}    erases_data: no\n`,
      'Line 7 of openspec/autobuild.yaml: "erases_data" is neither true nor false.',
    ],
    [
      'the same with another word, as a session could say it',
      `${CHECK}    erases_data: None.\n`,
      '"erases_data" is neither true nor false.',
    ],
    [
      'a command of several lines, of which Windows would only start the first',
      `${HEAD}checks:\n  - name: tests\n    minutes: 5\n    command: |\n      npm run build\n      npm test\n`,
      'Line 6 of openspec/autobuild.yaml: "command" has more than one line. | Write all of it on one line, and join its parts with "&&".',
    ],
    ['a list that is none', `${HEAD}files: .env\n`, '"files" is not a list.'],
    [
      'a list where names should be',
      `${ORDER}    needs: [add-grocery-list]\n`,
      '"needs" is not made of names',
    ],
    [
      'a name for another place',
      `${HEAD}files:\n  - ../secrets.txt\n`,
      'Line 4 of openspec/autobuild.yaml: "../secrets.txt" is not a file inside of the project.',
    ],
    ['a full path', `${HEAD}files: ['C:\\work\\.env']\n`, 'is not a file inside of the project.'],
    ['a name with nothing in it', `${HEAD}order:\n  -\n`, '"change" is missing.'],
    [
      'another name for a text',
      `${HEAD}order:\n  - change: *x\n`,
      'Line 4 of openspec/autobuild.yaml: "change" has no text.',
    ],
    [
      'a list that does not end',
      `${HEAD}files: [.env\n`,
      'Line 4 of openspec/autobuild.yaml: This cannot be read:',
    ],
    [
      'a name that is there twice',
      `${HEAD}builder: Codex\n`,
      'Line 3 of openspec/autobuild.yaml: This cannot be read: Map keys must be unique.',
    ],
    [
      'a tab',
      `${HEAD}order:\n\t- change: a\n`,
      'Line 4 of openspec/autobuild.yaml: This cannot be read:',
    ],
    [
      'another encoding, as older versions of PowerShell write it',
      Buffer.from(`\ufeff${HEAD}`, 'utf16le').toString('utf8'),
      'is not saved as UTF-8, so it cannot be read. | Save it with this encoding',
    ],
    ['nothing', '', 'has no fields, such as "version: 1". | Put its text back, or delete the file'],
    ['another text', 'Buy some milk\n', 'has no fields, such as "version: 1".'],
  ])('%s', (_, text, message) => {
    expect(problemIn(text)).toContain(message);
  });

  it.each([
    // In two parts, because the search before a push takes it for a real password.
    ['DATABASE_URL=postgres://me', 'made-up-word@example.com'].join(':'),
    '{DATABASE_URL: made-up-word}',
    '"made-up-word 1"',
  ])('never repeats a value that somebody wrote in the place of its name: %s', (entry) => {
    for (const field of ['values', 'secrets']) {
      const said = problemIn(`${HEAD}${field}:\n  - ${entry}\n`);
      expect(said).toContain(`Line 4 of openspec/autobuild.yaml: This entry of "${field}" is not`);
      expect(said).not.toContain('made-up');
    }
  });
});

it('the example of docs/plan-file.md is a plan', () => {
  const page = readFileSync(join(root, 'docs/plan-file.md'), 'utf8');
  const [, example = ''] = /```yaml\r?\n([^]*?)```/.exec(page) ?? [];
  const names = [...example.matchAll(/- change: (\S+)/g)].map(([, name = '']) => name);
  const plan = readPlan(example, { ...known, changes: names });
  expect(plan.order.length).toBeGreaterThan(2);
  expect(plan.checks.length).toBeGreaterThan(1);
  // The page explains each field that it has, and the example has each of them.
  const fields = [...example.matchAll(/^\s*(?:- )?([a-z_]+):/gm)].map(([, name = '']) => name);
  const wanted = [
    ...[
      'version',
      'builder',
      'order',
      'change',
      'needs',
      'leave_out',
      'not_ready',
      'checks',
      'name',
    ],
    ...['command', 'minutes', 'seconds', 'erases_data', 'beside', 'limits', 'hours', 'dollars'],
    ...['silent_minutes', 'check_rounds', 'reviews', 'step_back_from', 'new_session_after'],
    ...['protection', 'files', 'values', 'secrets', 'answers', 'question', 'answer'],
    ...['from', 'proves', 'tests', 'prepares', 'may_erase', 'failed', 'repair_first', 'try'],
  ];
  expect(wanted.filter((name) => !fields.includes(name))).toEqual([]);
  expect(wanted.filter((name) => !page.includes(`| \`${name}\``))).toEqual([]);
});
