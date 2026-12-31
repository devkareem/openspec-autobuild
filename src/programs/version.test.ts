import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { OLDEST, TESTED } from '../openspec/index.js';
import { findVersion, isOlder } from './index.js';

it('compares versions by their numbers', () => {
  const inOrder = ['1.17.0', '2.0.0-beta.1', '2.0.0', '2.0.1', '2.4.2', '2.10.0', '10.0.0'];
  for (const [i, a] of inOrder.entries())
    for (const [j, b] of inOrder.entries()) expect(isOlder(a, b), `${a} < ${b}`).toBe(i < j);
});

it('finds the version between other lines', () => {
  expect(findVersion('2.4.2\n')).toBe('2.4.2');
  expect(findVersion('A note.\r\nv3.0.0-beta.1+5\r\n')).toBe('3.0.0-beta.1');
  expect(findVersion('needs Node 22.20.0 or newer')).toBeUndefined();
  expect(findVersion('')).toBeUndefined();
});

it('names the versions that the tests really use', () => {
  const { devDependencies } = JSON.parse(
    readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
  ) as { devDependencies: Record<string, string> };
  expect(devDependencies['@fission-ai/openspec']).toBe(TESTED);
  expect(devDependencies['openspec-oldest']).toBe(`npm:@fission-ai/openspec@${OLDEST}`);
});
