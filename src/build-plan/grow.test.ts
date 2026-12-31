// What happens to a file that a person has edited.
import { describe, expect, it } from 'vitest';
import { Problem } from '../messages/index.js';
import { checkOrder } from './check.js';
import { checkCanBeEdited } from './edit.js';
import { readPlan } from './file.js';
import { grow, type Facts } from './grow.js';

const facts = (more: Partial<Facts> = {}): Facts => ({
  ...{ changes: ['a', 'b', 'c'], notReady: new Map(), fromSpecs: new Map(), proposed: new Map() },
  ...{ builder: 'Claude Code', ...more },
});
const need = (change: string, why = `It uses ${change}.`) => [{ change, why }];
const HEAD = 'version: 1\nbuilder: Codex\n';
const list = (names: string) =>
  `${HEAD}order:\n${names
    .split(' ')
    .map((name) => `  - change: ${name}\n`)
    .join('')}`;
const orderOf = (text: string) =>
  readPlan(text)
    .order.map(({ name }) => name)
    .join(' ');

/** Edited by a person: another order, notes everywhere, quotes, a line in one piece, and their own values. */
const EDITED = `# Ask Sam before you change this.

version:   1
builder: 'Codex'   # it was free

order:   # agreed with everybody

  # The fast one first.
  -   change: c
      leave_out:  true

  - change: "b"


    needs:
      # Sam said so.
      c: >-
        It shows the prices
        that c reads.
      # And so did Kim.
    # Do not move this one.
  - {change: a,leave_out: true}
  # Nothing comes after a.

checks: [ {name: tests, command: 'npm  test', minutes: 7.50} ]
limits: {reviews: 3}
answers:
  - question: What is the postal code?
    answer: 01067
  - question: Which phone number?
    answer: +4930123456
  - {question: How many?, answer: 1e3}
  - question: Which currency?
    answer: |
      Euro,
      # and nothing else.
# The end.
`;

it('leaves a file as it is, to the letter, when nothing is new', () => {
  // It waits for c, which is left out.
  const text = EDITED.replace(
    'checks:',
    'not_ready:\n  b: It waits for c.   # Kim knows more.\nchecks:',
  );
  expect(grow(text, facts())).toEqual({ text, news: [] });
  expect(grow(text.trimEnd(), facts())).toEqual({ text: text.trimEnd(), news: [] });
});

it('adds only the lines of a new change, and writes no other line anew', () => {
  const changes = ['a', 'b', 'c', '007'];
  const proposed = new Map([
    ['007', need('c', 'It prints: the "prices" # of c.')],
    ['a', need('b')],
  ]);
  const { text, news } = grow(EDITED, facts({ changes, proposed }));
  expect(news).toEqual(['New in the plan: "007".']);
  expect(text).toBe(
    EDITED.replace(
      '  # Nothing comes after a.\n',
      `  - change: "007"
    needs:
      c: 'It prints: the "prices" # of c.'

# Not built now, and why. The program writes this list anew each time.
not_ready:
  b: It waits for c.
  "007": It waits for c.
  # Nothing comes after a.
`,
    ),
  );
  const answers = readPlan(text).answers.map(({ answer }) => answer);
  expect(answers.slice(0, 3)).toEqual(['01067', '+4930123456', '1e3']);
  expect(grow(text, facts({ changes, proposed }))).toEqual({ text, news: [] });
});

describe('keeps every note, wherever a person puts it', () => {
  const NOTE = '# Ask Sam for the colors.';
  it.each<[string, string, Partial<Facts>]>([
    [
      'at the top of the order, when the first change is finished',
      list('a b c').replace('order:\n', `order:\n  ${NOTE}\n\n`),
      { changes: ['b', 'c'] },
    ],
    [
      'above a change that is finished',
      list('a b').replace('  - change: a\n', `  ${NOTE}\n  - change: a\n`),
      { changes: ['b'] },
    ],
    [
      'behind a change that is finished, and at its need',
      `${list('a b')}    needs:\n      a: x ${NOTE}\n`,
      { changes: ['b', 'c'] },
    ],
    [
      'below the last change, above the list of what is not built, when that goes away',
      `${list('a b c')}\n${NOTE}\n\n# Not built now, and why. The program writes this list anew each time.\nnot_ready:\n  b: It has no tasks.\n`,
      {},
    ],
    [
      'inside of the list of what is not built, when it changes',
      `${list('a b c')}not_ready:\n  ${NOTE}\n  b: It has no tasks.\n`,
      { notReady: new Map([['c', 'It has no specs.']]) },
    ],
    [
      'behind a reason, when the reason goes away',
      `${list('a b c')}not_ready:\n  b: It has "no" tasks. ${NOTE}\n  c: x\n`,
      { notReady: new Map([['c', 'x']]) },
    ],
    [
      'behind the name of that list, when all of it goes away',
      `${list('a b c')}not_ready: ${NOTE}\n  b: "It # waits"\n`,
      {},
    ],
    ['in an order that is still empty', `${HEAD}order:\n  ${NOTE}\n`, {}],
    ['behind an order that is still empty', `${HEAD}order: [] ${NOTE}\nchecks: []\n`, {}],
  ])('%s', (_, before, more) => {
    const { text } = grow(before, facts(more));
    expect(text).toContain(NOTE);
    // Without the lines of the program itself, every line is still there, and in the same order.
    const own = before
      .split('\n')
      .filter((line) => line && !/not_ready|# Not built|: It has|"It # waits"|\[\]/.test(line));
    expect(text.split('\n').filter((line) => own.includes(line))).toEqual(own);
    expect(grow(text, facts(more))).toEqual({ text, news: [] });
  });
});

it('writes nothing about a change that is finished', () => {
  const before = `${list('a b c')}    needs: {a: x, b: y}\n`;
  expect(grow(before, facts({ changes: ['b', 'c'] }))).toEqual({ text: before, news: [] });
});

describe('puts a new change', () => {
  const changes = ['a', 'b', 'c', 'n', 'o'];
  it.each<[string, Facts['proposed'], string, string]>([
    ['behind all others, when nothing needs it', new Map([['n', need('b')]]), 'c b a', 'c b a n o'],
    ['before the first one that needs it', new Map([['b', need('n')]]), 'c b a', 'c n b a o'],
    [
      'also when it is only needed through another new one',
      new Map([
        ['b', need('n')],
        ['n', need('o')],
      ]),
      'c b a',
      'c o n b a',
    ],
  ])('%s', (_, proposed, before, after) => {
    const { text } = grow(list(before), facts({ changes, proposed }));
    expect(orderOf(text)).toBe(after);
  });

  it('and leaves the order of the person alone when a session says something against it', () => {
    const proposed = new Map([
      ['b', need('n')],
      ['n', need('a')],
    ]);
    const { text, news } = grow(list('b c a'), facts({ changes: ['a', 'b', 'c', 'n'], proposed }));
    expect(orderOf(text)).toBe('b c a n');
    expect(news).toEqual(['New in the plan: "n".', '"b" needs "n" now. It uses n.']);
    // Both are in the file now, and the person is asked, as for a circle.
    expect(() => {
      checkOrder(readPlan(text), ['a', 'b', 'c', 'n'], new Map());
    }).toThrow(
      'Line 4 of openspec/autobuild.yaml: "b" stands before "n", and needs it: It uses n.',
    );
  });

  it('and mixes up nothing when the new change makes a circle', () => {
    const proposed = new Map([
      ['a', need('n')],
      ['n', need('a')],
    ]);
    const { text } = grow(list('a b'), facts({ changes: ['a', 'b', 'n'], proposed }));
    expect(orderOf(text)).toBe('a b n');
    // Both are there, so that the person can take one of them out.
    expect(text).toContain('a: It uses a.');
    expect(text).toContain('n: It uses n.');
  });
});

it('moves a change with its notes behind a later one when the specs say so, and says why', () => {
  const fromSpecs = new Map([['c', need('b', 'It modifies the requirement "X" that b adds.')]]);
  const before = list('c a b').replace('  - change: c\n', '  # About c.\n  - change: c # !\n');
  const { text, news } = grow(before, facts({ fromSpecs }));
  expect(text).toBe(
    `${list('a b')}  # About c.\n  - change: c # !\n    needs:\n      b: It modifies the requirement "X" that b adds.\n`,
  );
  expect(news).toEqual([
    '"c" needs "b" now. It modifies the requirement "X" that b adds.',
    '"c" moved behind "b", because the specs want it there.',
  ]);
  // Whoever takes it out gets it back, because the specs have not changed.
  const without = text.replace(/ {4}needs:\n.*\n/, '');
  expect(grow(without, facts({ fromSpecs })).text).toBe(text);
});

it('puts a new change in front of one that is there when the specs say so, and moves nothing', () => {
  const fromSpecs = new Map([['a', need('n')]]);
  const { text, news } = grow(list('a b c'), facts({ changes: ['a', 'b', 'c', 'n'], fromSpecs }));
  expect(orderOf(text)).toBe('n a b c');
  expect(news).toEqual(['New in the plan: "n".', '"a" needs "n" now. It uses n.']);
});

it('keeps what a person took out or wrote themselves', () => {
  const before = list('a b c').replace(
    'change: c\n',
    'change: c\n    needs: {b: My own reason.}\n',
  );
  const proposed = new Map([
    ['b', need('a')],
    ['c', [...need('a'), ...need('b', 'Another reason.')]],
  ]);
  const { text } = grow(before, facts({ changes: ['a', 'b', 'c', 'd'], proposed }));
  expect(text).toBe(`${before}  - change: d\n`);
});

describe('adds a need to a change that is written', () => {
  const fromSpecs = new Map([['b', need('a', 'It says "a, b" {and} # c: d.')]]);
  const quoted = '"a": "It says \\"a, b\\" {and} # c: d."';
  const lines = `      a: 'It says "a, b" {and} # c: d.'\n`;
  it.each([
    ['without needs', '  - change: b # !\n', `  - change: b # !\n    needs:\n${lines}`],
    [
      'with needs',
      '  - change: b\n    needs:\n      c: x\n      # !\n    leave_out: false\n',
      `  - change: b\n    needs:\n      c: x\n      # !\n${lines}    leave_out: false\n`,
    ],
    [
      'with an empty name',
      '  - change: b\n    needs: # !\n    leave_out: false\n',
      `  - change: b\n    needs: # !\n${lines}    leave_out: false\n`,
    ],
    [
      'with needs in one line',
      '  - change: b\n    needs: { c: x, } # !\n',
      `  - change: b\n    needs: { c: x, ${quoted}} # !\n`,
    ],
    [
      'with none in one line',
      '  - change: b\n    needs: {}\n',
      `  - change: b\n    needs: {${quoted}}\n`,
    ],
    ['in one line', '  - {change: b}\n', `  - {change: b, needs: {${quoted}}}\n`],
    [
      'in one line, with needs',
      '  - {change: b, needs: {c: x}}\n',
      `  - {change: b, needs: {c: x, ${quoted}}}\n`,
    ],
  ])('%s', (_, entry, after) => {
    const start = list('a c');
    expect(grow(start + entry, facts({ fromSpecs })).text).toBe(start + after);
  });
});

it('keeps the ends of lines of Windows, and the mark at the beginning', () => {
  const before = `\ufeff${EDITED.replaceAll('\n', '\r\n')}`;
  const changes = ['a', 'b', 'c', 'd'];
  const { text } = grow(before, facts({ changes }));
  expect(text).toBe(`\ufeff${grow(EDITED, facts({ changes })).text.replaceAll('\n', '\r\n')}`);
  // Also when the last line has no end.
  expect(grow(list('a b').replaceAll('\n', '\r\n').trimEnd(), facts()).text).toBe(
    list('a b c').replaceAll('\n', '\r\n'),
  );
});

it.each([
  ['', 'version: 1\nbuilder: Codex\norder:\n'],
  ['order:\n', 'version: 1\norder:\n'],
  ['order: []\n', 'version: 1\norder:\n'],
  ['order: ~\n', 'version: 1\norder:\n'],
])('fills an order that has nothing in it: "%s"', (order, start) => {
  const reason = new Map([['2027', 'It has no tasks.']]);
  const now = facts({ changes: ['a', '2027'], notReady: reason });
  const { text } = grow(`version: 1\n${order}builder: Codex\n`, now);
  const rest = `
# Not built now, and why. The program writes this list anew each time.
not_ready:
  "2027": It has no tasks.
`;
  expect(text).toBe(
    `${start}  - change: a\n  - change: "2027"\n${rest}${order ? 'builder: Codex\n' : ''}`,
  );
  expect(grow(text, now).text).toBe(text);
  // When everything is ready, nothing is left of the list, also no empty line.
  const { text: ready } = grow(text, { ...now, notReady: new Map() });
  expect(ready).toBe(text.replace(rest, ''));
});

describe('says at once when it cannot add to a file', () => {
  it.each([
    ['{version: 1, builder: Codex}\n', 'Line 1 of openspec/autobuild.yaml: All fields are between'],
    [`${HEAD}order: [{change: a}]\n`, 'Line 3 of openspec/autobuild.yaml: The order is between'],
    [
      `${HEAD}order:\n  -\n    change: a\n`,
      'Line 5 of openspec/autobuild.yaml: This change does not',
    ],
    [`${HEAD}order:\n  - &x {change: a}\n`, 'This change does not begin right behind its "- "'],
  ])('%j', (text, message) => {
    expect(() => {
      checkCanBeEdited(text);
    }).toThrow(message);
  });

  it('and writes nothing that says something else than it should', () => {
    // Nobody writes this, and the program has no way of its own for it.
    const before = `${list('a c')}  - change: b\n    needs: ~\n`;
    const fromSpecs = new Map([['b', need('a')]]);
    expect(() => grow(before, facts({ fromSpecs }))).toThrow(Problem);
    expect(() => grow(before, facts({ fromSpecs }))).toThrow(
      'in which this program cannot add to it',
    );
  });
});
