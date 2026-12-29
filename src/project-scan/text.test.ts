import { expect, it } from 'vitest';
import { asText, type Scan } from './index.js';

const escape = String.fromCharCode(27);

const scanOf = (name: string, message = 'x'): Scan => ({
  version: 1,
  project: '/project',
  openspec: { version: '2.4.2', from: 'project' },
  changes: [
    {
      name,
      state: 'not ready',
      tasks: { finished: 0, planned: 1 },
      reasons: [
        { message, next: 'Do it.' },
        { message: 'y', next: 'Do it.' },
      ],
    },
  ],
});

it('does not pass on codes that change the terminal, or lines that look like its own', () => {
  const name = `add${escape}[31m\nfake  ready  0 of 1 task`;
  const text = asText(scanOf(name, `bad ${escape}]0;title\u0007 \u009b2J`));
  // eslint-disable-next-line no-control-regex
  expect(text).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/);
  expect(text).not.toMatch(/^fake/m);
});

it('says the same next step once, after its last reason', () => {
  expect(asText(scanOf('a', 'one\r\n\r\ntwo\r\n'))).toBe(
    [
      'Project: /project',
      'OpenSpec: 2.4.2, from this project',
      '',
      '1 change is not finished:',
      'a  not ready             0 of 1 task',
      '  - one',
      '    two',
      '  - y',
      '    Next: Do it.',
    ].join('\n'),
  );
});
