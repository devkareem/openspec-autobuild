import { describe, expect, it } from 'vitest';
import { newFolder, put } from '../../test/helpers.js';
import { checksAnswer, type SampleCheck } from '../../test/planned.js';
import { join } from 'node:path';
import { wrongWithAnswers, wrongWithFound } from './find-checks.js';

const folder = newFolder();
for (const file of ['package.json', 'docs/how to test.md']) put(join(folder, file), 'x');

const check = (more: Partial<SampleCheck> = {}): SampleCheck => ({
  ...{ name: 'tests', command: 'npm test', from: 'package.json', proves: 'It works.' },
  ...more,
});
const long = 'long '.repeat(100);

describe('refuses what cannot be an answer', () => {
  it.each<[string, SampleCheck[], string[]]>([
    ['nothing at all', [], []],
    ['a right one', [check(), check({ name: 'lint', beside: ['tests'], erases: 'A shop.' })], []],
    ['a file in a folder', [check({ from: 'docs/how to test.md' })], []],
    ['a name twice', [check(), check()], ['"tests" is there twice.']],
    [
      'a long name',
      [check({ name: long })],
      [`The name "${long}" is not one line of up to 40 letters.`],
    ],
    ['no name', [check({ name: ' ' })], ['The name " " is not one line of up to 40 letters.']],
    ['two lines', [check({ command: 'a\nb' })], ['The command of "tests" is not one line.']],
    ['no command', [check({ command: '' })], ['The command of "tests" is not one line.']],
    ...['Makefile', '', '../package.json', '/etc/passwd', 'C:\\x'].map(
      (from): [string, SampleCheck[], string[]] => [
        `a file that is not there: "${from}"`,
        [check({ from })],
        [`"tests" is said to be from "${from}", and there is no such file in this folder.`],
      ],
    ),
    [
      'a whole page',
      [check({ proves: long, erases: '' })],
      [
        'What "tests" proves is not one sentence of up to 300 letters.',
        'What "tests" erases is not one sentence of up to 300 letters. Give null when it erases nothing.',
      ],
    ],
    ...['tests', 'lint'].map((other): [string, SampleCheck[], string[]] => [
      `beside ${other}`,
      [check({ beside: [other] })],
      [`"tests" cannot run beside "${other}", which is no other check of the answer.`],
    ]),
  ])('%s', (_, checks, wrong) => {
    expect(wrongWithFound(checksAnswer(...checks), folder)).toEqual(wrong);
  });

  it.each([
    undefined,
    null,
    [],
    {},
    { checks: 'all' },
    { checks: [null] },
    { checks: [{ name: 'x' }] },
  ])('another form: %j', (data) => {
    expect(wrongWithFound(data, folder)).toEqual([
      'The answer does not have the form that was asked for.',
    ]);
  });

  it.each(['None', 'nothing', 'no', 'null', 'N/A', 'None.'])(
    'a word for nothing, which would be taken for the name of some data: %s',
    (erases) => {
      expect(wrongWithFound(checksAnswer(check({ erases })), folder)).toEqual([
        'What "tests" erases is not one sentence of up to 300 letters. Give null when it erases nothing.',
      ]);
    },
  );
});

describe('refuses what cannot be an answer about the checks of a person', () => {
  // Nobody has to repeat these, so they can be as they are.
  const given = [{ name: long }, { name: 'e2e' }];
  const one = { proves: 'It works.', tests: true, prepares: false, erases: null };
  it.each<[string, unknown, string[]]>([
    [
      'a right one, in another order',
      [
        { ...one, number: 2, erases: 'The shop.' },
        { ...one, number: 1 },
      ],
      [],
    ],
    ['one that is missing', [{ ...one, number: 2 }], ['Number 1 is missing.']],
    [
      'one twice, and one that nobody knows',
      [1, 2, 2, 3, 0].map((number) => ({ ...one, number })),
      [
        'Number 2 is there twice.',
        'There is no command with the number 3.',
        'There is no command with the number 0.',
      ],
    ],
    [
      'a word for nothing',
      [
        { ...one, number: 1 },
        { ...one, number: 2, erases: 'None' },
      ],
      [
        'What "e2e" erases is not one sentence of up to 300 letters. Give null when it erases nothing.',
      ],
    ],
    [
      'another form',
      [{ ...one, number: '1' }],
      ['The answer does not have the form that was asked for.'],
    ],
  ])('%s', (_, checks, wrong) => {
    expect(wrongWithAnswers({ checks }, given)).toEqual(wrong);
  });
});
