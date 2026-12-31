import { chmodSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newFolder, put } from '../../test/helpers.js';
import { behindBatchFile, findOnPath } from './index.js';

/** The last line of a batch file as npm writes it, for a script and for a program. */
const npm = (target: string) =>
  `@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\n${target} %*\r\n`;

describe('What a batch file starts', () => {
  const script = 'node_modules/some-agent/start.js';
  const program = 'node_modules/some-agent/some-agent.exe';

  it.each([
    ['of npm, for a script', npm(`"%_prog%"  "%dp0%/${script}"`), script],
    ['of npm, for a program', npm(`"%dp0%/${program}"  `), program],
    ['of pnpm', `@node  "%~dp0/${script}" %*\r\n`, script],
  ])('is found: %s', (_, text, target) => {
    // Names that Windows would change on the way through a batch file.
    const folder = newFolder('100% mine & co %PATH%');
    const file = join(folder, 'some-agent.cmd');
    put(file, text);
    put(join(folder, target), '');
    chmodSync(join(folder, target), 0o755);
    const real = join(folder, target);
    expect(behindBatchFile(file)).toEqual(
      target === script ? { file: process.execPath, args: [real] } : { file: real, args: [] },
    );
  });

  it('is unknown when it is something else, or not there', () => {
    const folder = newFolder();
    for (const text of ['@echo hello\r\n', npm('"%SOME_FOLDER%/x.js"'), npm(`"%dp0%/${script}"`)]) {
      put(join(folder, 'x.cmd'), text);
      expect(behindBatchFile(join(folder, 'x.cmd'))).toBeUndefined();
    }
  });

  it('is the file itself when it is no batch file', () => {
    expect(behindBatchFile('/some/where/agent')).toEqual({ file: '/some/where/agent', args: [] });
  });
});

it('finds programs only in full folders of the PATH that it is given', () => {
  const folder = newFolder('programs');
  const name = process.platform === 'win32' ? 'made-up.exe' : 'made-up';
  put(join(folder, name), '');
  chmodSync(join(folder, name), 0o755);
  expect(findOnPath('made-up', { PATH: folder })).toBe(join(folder, name));
  expect(findOnPath('made-up', { PATH: '.' })).toBeUndefined();
  expect(findOnPath('made-up', {})).toBeUndefined();
});
