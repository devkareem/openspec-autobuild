import { expect, test } from 'vitest';

test('fails on purpose, only on macOS', () => {
  expect(process.platform).not.toBe('darwin');
});
