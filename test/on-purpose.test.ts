import { expect, test } from 'vitest';

test('fails on purpose, only on Linux', () => {
  expect(process.platform).not.toBe('linux');
});
