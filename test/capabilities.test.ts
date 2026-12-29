import { ESLint } from 'eslint';
import { expect, it } from 'vitest';
import { root } from './helpers.js';

const messages = async (file: string, text: string) => {
  const [result] = await new ESLint({ cwd: root }).lintText(text, { filePath: file });
  return result?.messages.filter((m) => m.ruleId === 'capabilities/own-folder').length;
};

it('lint refuses an import from inside the folder of another capability', async () => {
  const file = 'src/project-scan/scan.ts';
  for (const text of [
    "import { findOpenSpec } from '../openspec/find.js';",
    "export { findOpenSpec } from '../openspec/find.js';",
    "export * from '../openspec/find.js';",
    "import type { OpenSpec } from '../../src/openspec/find.js';",
    "export const find = import('../openspec/find.js');",
    "export type Find = import('../openspec/find.js').OpenSpec;",
  ])
    expect(await messages(file, `${text}\n`), text).toBe(1);
  for (const text of [
    "import { findOpenSpec } from '../openspec/index.js';",
    "import { judge } from './state.js';",
    "import { judge } from '../project-scan/state.js';",
    "import { join } from 'node:path';",
  ])
    expect(await messages(file, `${text}\n`), text).toBe(0);
});
