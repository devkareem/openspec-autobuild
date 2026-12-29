import { describe, expect, it } from 'vitest';
import type { Change } from '../openspec/index.js';
import { judge } from './state.js';

const change = (more: Partial<Change>): Change => ({
  ...{ name: 'add-x', finished: 0, planned: 2, missing: [], faults: [] },
  ...more,
});

describe('the state of a change', () => {
  it.each([
    [0, 2, 'ready'],
    [1, 2, 'started'],
    [2, 2, 'built but not proven'],
    [0, 0, 'not ready'],
  ])('%i of %i tasks: %s', (finished, planned, state) => {
    expect(judge(change({ finished, planned }), 'openspec').state).toBe(state);
  });
});

it('leaves out the name of a missing file when it could run as a command', () => {
  const missing = [{ artifact: '$(touch x)', file: 'x.md' }];
  expect(judge(change({ missing }), 'openspec').reasons[0]?.next).toBe(
    'Let your coding agent write it, the way the schema of this change describes it.',
  );
});

describe('the name of a change in a command', () => {
  const next = (name: string) =>
    judge(change({ name, faults: [{ message: 'x', seenWith: 'validate' }] }), 'openspec').reasons[0]
      ?.next;

  it('gets quotes only when it needs them', () => {
    expect(next('add-x.2')).toMatch(/: openspec validate add-x\.2 --strict$/);
    expect(next("Más & 100% (it's)")).toMatch(
      /: openspec validate "Más & 100% \(it's\)" --strict$/,
    );
  });

  it.each(['$(touch x)', '`touch x`', '$HOME', 'a"; touch x; "', 'a\\', 'a\ntouch x', '-x', 'a!b'])(
    'is left out when it could run as a command: %j',
    (name) => {
      expect(next(name)).toBe(
        'Give the folder of this change a name of small letters, numbers and hyphens first, and scan again.',
      );
    },
  );
});
