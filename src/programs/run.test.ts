import { join } from 'node:path';
import { expect, it } from 'vitest';
import { newFolder, programFolder } from '../../test/helpers.js';
import { firstLine, run } from './index.js';

const windows = process.platform === 'win32';
const nameOf = (program: string) => (windows ? `${program}.cmd` : program);

it('passes on folders with special characters, output and exit code', async () => {
  const folder = newFolder("It's (é) 計画 & 100% %PATH% ^x");
  const file = join(
    programFolder(
      'say',
      'console.log(process.cwd(), process.argv.slice(2).join("|")); console.error("no"); process.exitCode = 3;',
    ),
    nameOf('say'),
  );
  expect(await run(file, ['list', '--json'], { cwd: folder })).toEqual({
    code: 3,
    out: `${folder} list|--json\n`,
    err: 'no\n',
  });
});

it('keeps a character that arrives in two pieces', async () => {
  const script =
    'process.stdout.write(Buffer.from([0xe8, 0xa8])); setTimeout(() => process.stdout.write(Buffer.from([0x88])), 50)';
  const { out } = await run(process.execPath, ['-e', script], { cwd: newFolder() });
  expect(out).toBe('\u8a08');
});

it('refuses what the command line of Windows would change', async () => {
  const settings = { cwd: newFolder() };
  await expect(run('x.cmd', ['a & b'], settings)).rejects.toThrow('cannot be given');
  await expect(run('x.cmd', ['%PATH%'], settings)).rejects.toThrow('cannot be given');
  await expect(run('x.cmd', [], { cwd: '\\\\server\\share' })).rejects.toThrow('network folder');
});

it('finds the first line with words', () => {
  expect(firstLine({ code: 1, out: 'later', err: '\n---\n  Error: x\n at y' })).toBe('Error: x');
  expect(firstLine({ code: 5, out: '', err: '' })).toBe('it ended with code 5 and said nothing');
});
