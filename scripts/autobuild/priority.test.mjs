import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { constants } from 'node:os';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const PROCESSES = pathToFileURL(resolve(import.meta.dirname, 'processes.mjs')).href;

test('everything that a run starts lets other programs go first', () => {
  const grandchild = `process.stdout.write(String(os.getPriority()))`;
  const child = `process.stdout.write(cp.execFileSync(process.execPath, ['-e', ${JSON.stringify(grandchild)}]))`;
  const run = `import cp from 'node:child_process';
    const { giveWay } = await import('${PROCESSES}');
    giveWay();
    process.stdout.write(cp.execFileSync(process.execPath, ['-e', ${JSON.stringify(child.replace('cp.', "require('node:child_process').").replace('os.', "require('node:os')."))}]));`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', run], {
    encoding: 'utf8',
  });
  assert.equal(Number(out), constants.priority.PRIORITY_BELOW_NORMAL);
});
