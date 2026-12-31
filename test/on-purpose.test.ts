import { expect, test } from 'vitest';

test('fails on purpose, only on Windows', () => {
  expect(process.platform).not.toBe('win32');
});
