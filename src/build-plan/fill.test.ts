// The checks in a file that a person has edited.
import { describe, expect, it } from 'vitest';
import { readPlan, type Check } from './file.js';
import { fill } from './fill.js';

const HEAD = 'version: 1\nbuilder: Codex\n';
const tests = 'checks:\n  - name: tests\n    command: npm test\n    minutes: 5\n';

/** Brings every check of this text to this state. */
const withAll = (text: string, more: Partial<Check>) =>
  fill(
    text,
    readPlan(text).checks.map((check) => ({ ...check, ...more })),
  );

const found: Check = {
  ...{ name: 'e2e: all', command: 'npm run "e2e" # all', from: 'a b.json', proves: 'It # works.' },
  ...{ tests: true, prepares: true, minutes: 30, beside: ['lint', 'a, b'] },
  ...{ erasesData: true, erases: 'The shop: "all" of it.' },
  ...{ repairFirst: false, leaveOut: false, try: true },
};
const LINES = `  - name: "e2e: all"
    command: 'npm run "e2e" # all'
    from: a b.json
    proves: "It # works."
    tests: true
    prepares: true
    minutes: 30
    beside: [lint, "a, b"]
    erases_data: 'The shop: "all" of it.'
`;
const lint: Check = { ...found, name: 'lint', command: 'lint', beside: [], erasesData: false };
delete lint.erases;
const other: Check = { ...lint, name: 'a, b' };

it.each([
  ['without a list', HEAD, `${HEAD}\nchecks:\n`, ''],
  ['with an empty name', `${HEAD}checks: # !\nlimits:\n`, `${HEAD}checks: # !\n`, 'limits:\n'],
  ['without an end of the last line', HEAD.trimEnd(), `${HEAD}\nchecks:\n`, ''],
])('writes what was found into a file %s', (_, before, start, end) => {
  const after = fill(before, [found, lint, other]);
  expect(after.startsWith(start + LINES)).toBe(true);
  expect(after.endsWith(end)).toBe(true);
  expect(readPlan(after).checks).toEqual([found, lint, other]);
  expect(fill(after, [found, lint, other])).toBe(after);
});

it('says in the file that there are none', () => {
  expect(fill(`${HEAD}checks: # !\nlimits:\n`, [])).toBe(`${HEAD}checks: [] # !\nlimits:\n`);
  expect(fill(HEAD, [])).toBe(`${HEAD}\nchecks: []\n`);
});

describe('writes only its own fields, and keeps every note', () => {
  const tried = { seconds: 12, failed: 'It ended with code 1.' };
  const lines = '    seconds: 12\n    failed: It ended with code 1.\n';
  it.each([
    ['at the end', `${HEAD}${tests}`, `${HEAD}${tests}${lines}`],
    [
      'between other fields, with notes',
      `${HEAD}${tests}    seconds: 3 # on my laptop\n    try: false\n      # Ask Sam.\n  # The end.\nlimits:\n`,
      `${HEAD}${tests}    seconds: 12 # on my laptop\n    try: false\n      # Ask Sam.\n    failed: It ended with code 1.\n  # The end.\nlimits:\n`,
    ],
    [
      'with another indentation, and the ends of lines of Windows',
      `${HEAD}checks:\n-   command: x\n    name: tests\n    minutes: 5`.replaceAll('\n', '\r\n'),
      `${HEAD}checks:\n-   command: x\n    name: tests\n    minutes: 5\n${lines}`,
    ],
  ])('%s', (_, before, after) => {
    const text = withAll(before, tried);
    expect(text.replaceAll('\r\n', '\n')).toBe(after);
    expect(withAll(text, tried)).toBe(text);
  });

  it('and takes them out again', () => {
    const text = `${HEAD}${tests}    seconds: 3 # on my laptop\n    failed: No.\n    try: false\n`;
    const wanted = readPlan(text).checks.map((check) => {
      const { seconds, failed, ...rest } = check;
      expect([seconds, failed]).toEqual([3, 'No.']);
      return rest;
    });
    expect(fill(text, wanted)).toBe(`${HEAD}${tests}  # on my laptop\n    try: false\n`);
  });
});

it.each([
  'checks: [{name: tests, command: x, minutes: 5}]\n',
  'checks:\n  - {name: tests, command: x, minutes: 5}\n',
])('writes nothing when the file would say something else than it should: %j', (checks) => {
  expect(() => withAll(HEAD + checks, { seconds: 1 })).toThrow(
    /^Line [34] of openspec\/autobuild\.yaml: This check is between "\{" and "\}", and nothing can be added there\.$/,
  );
  expect(withAll(HEAD + checks, {})).toBe(HEAD + checks);
});

describe('writes what it should or says why not, in whatever form of YAML the checks are', () => {
  /** With a place for its number, because each needs its own name. */
  const forms = {
    block: '  - name: N\n    command: x\n    minutes: 5\n',
    braces: '  - {name: N, command: x, minutes: 5}\n',
    'braces over two lines': '  - {name: N,\n     command: x, minutes: 5}\n',
    'a dash alone': '  -\n    name: N\n    command: x\n    minutes: 5\n',
    'names in quotes': '  - "name": N\n    \'command\': "x"\n    minutes: 5 # slow\n',
    'a list at its end': '  - name: N\n    command: x\n    minutes: 5\n    beside: []\n',
    'a long text at its end': '  - name: N\n    minutes: 5\n    command: >-\n      x\n\n',
    'a mark': '  - &N\n    name: N\n    command: x\n    minutes: 5\n',
    'its names one by one': '  - ? name\n    : N\n    ? command\n    : x\n    ? minutes\n    : 5\n',
  };
  const pairs = Object.keys(forms).flatMap((one) => Object.keys(forms).map((two) => [one, two]));
  it.each(pairs)('%s, %s', (...names) => {
    const [one = '', two = ''] = names.map((name) => forms[name as keyof typeof forms]);
    const text = `${HEAD}checks:\n${[one, two, one].map((form, i) => form.replaceAll('N', `n${i}`)).join('')}limits:\n`;
    const more = { seconds: 1, tests: true, failed: 'It ended: {x}, # y.' };
    const wanted = readPlan(text).checks.map((check) => ({ ...check, ...more }));
    const write = () => readPlan(fill(text, wanted)).checks;
    if (names.some((name) => name.startsWith('braces')))
      expect(write).toThrow(/^Line \d+ of openspec\/autobuild\.yaml: This check is between/);
    else expect(write()).toEqual(wanted);
  });
});

it('reads back every text of a session as it was written', () => {
  const signs = ['a\tb', '\u0007x', 'x\u2028y', '!x', '&x', '*x', '| x', '>-x', '%x', '@x', '`x`'];
  const texts = [
    ...signs,
    'yes-1',
    '123',
    '1e3',
    '- a',
    '#x',
    'a: b',
    '{x}',
    '"',
    "'",
    '~',
    '~/shop',
    'x #y',
  ];
  const checks = texts.map((text) => ({
    ...{ ...lint, name: text, command: text, from: text, proves: text, beside: [] },
    ...{ erasesData: true, erases: text },
  }));
  expect(readPlan(fill(HEAD, checks)).checks).toEqual(checks);
});

it('adds to a check whose command is written over several lines', () => {
  const text = `${HEAD}checks:\n  - name: tests\n    minutes: 5\n    command: >\n      npm run build &&\n      npm test\nlimits:\n`;
  expect(withAll(text, { seconds: 1 })).toBe(text.replace('limits:', '    seconds: 1\nlimits:'));
});
