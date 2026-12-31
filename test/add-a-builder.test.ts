import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newFolder, root } from './helpers.js';
import { scriptedAdapter } from './scripted-agent/index.js';

const read = (file: string) => readFileSync(join(root, file), 'utf8');
const guide = read('docs/add-a-builder.md');

/** The first column of the table in this step. */
const namesIn = (step: string, title: string) => {
  const section = guide.split(/^## /m).find((text) => text.startsWith(step)) ?? '';
  const table = section.slice(section.indexOf(`| ${title} |`)).split('\n\n')[0] ?? '';
  return Array.from(table.matchAll(/^\| `([^`]+)`/gm), ([, name]) => name).sort();
};

describe('The scripted agent follows the steps of docs/add-a-builder.md', () => {
  const adapter = scriptedAdapter(newFolder('script'));

  it('with an adapter of the parts that it names, and no others', () => {
    expect(namesIn('3. ', 'Part')).toEqual(Object.keys(adapter).sort());
  });

  it('with a reader of the parts that it names, and no others', () => {
    const { reader } = adapter.open({ prompt: 'Say hello.', folder: newFolder() }, undefined);
    expect(namesIn('4. ', 'Part')).toEqual(Object.keys(reader).sort());
  });

  it('with the kinds of an early end that the contract has', () => {
    const contract = read('src/agent-sessions/contract.ts');
    const type = /export type Failure =([^;]+);/.exec(contract)?.[1] ?? '';
    const kinds = Array.from(type.matchAll(/^ {2}\| '([^']+)'/gm), ([, kind]) => kind);
    expect(namesIn('4. ', 'Kind')).toEqual(kinds.sort());
  });

  it('and it passes the tests of the contract, as every builder in the list does', () => {
    const tests = read('src/agent-sessions/contract.test.ts');
    const list = read('src/agent-sessions/builders.ts');
    expect(tests).toContain("itKeepsTheContract('The scripted agent'");
    const builders = Array.from(list.matchAll(/^ {2}(\w+)\(settings\),$/gm), ([, name]) => name);
    expect(builders).toEqual(['claudeCode', 'codex']);
    for (const name of builders) expect(tests).toContain(`agent: ${name}({ env: stand.env })`);
  });
});

it('Every file that docs/add-a-builder.md names is there', () => {
  const files = Array.from(
    guide.matchAll(/`((?:src|test|docs)\/[^`<]+)`/g),
    ([, file = '']) => file,
  );
  expect(files.length).toBeGreaterThan(8);
  expect(files.filter((file) => !existsSync(join(root, file)))).toEqual([]);
});
