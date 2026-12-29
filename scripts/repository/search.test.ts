import { symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { put } from '../../test/helpers.js';
import { commit, project, script } from './testing/project.js';

const NAMES = '# made up\nBlue Heron\n';
const home = ['', 'home', 'maria', 'shop'].join('/');

describe('the search at any time', () => {
  it('finds what is not committed yet, and leaves ignored files out', async () => {
    const folder = project({ names: NAMES });
    put(join(folder, 'node_modules/x.txt'), 'Blue Heron');
    expect((await script(folder, 'search.ts')).code).toBe(0);
    put(join(folder, 'new.txt'), 'Blue Heron');
    const { code, err } = await script(folder, 'search.ts');
    expect(code).toBe(1);
    expect(err).toContain('  new.txt, line 1: the name in line 2 of your list\n');
    expect(err).toContain('Next: Remove it from the files before you commit them.');
    commit(folder, 'Too late');
    expect((await script(folder, 'search.ts')).err).toContain('Next: Take it out of the commits');
  });

  it.skipIf(process.platform === 'win32')('reads where a link goes', async () => {
    const folder = project();
    symlinkSync(home, join(folder, 'link'));
    expect((await script(folder, 'search.ts')).err).toContain('link, line 1: the home folder');
  });

  it('says what is wrong with a command, and does not call that a clean search', async () => {
    const folder = project();
    for (const [args, message] of [
      [['--generl'], /^Unknown option '--generl'\.\nNext: Use no option, or --general/],
      [['--folder', 'nowhere'], /^There is no folder nowhere, so nothing was searched\.\nNext: /],
    ] as const)
      expect(await script(folder, 'search.ts', [...args])).toMatchObject({
        code: 1,
        out: '',
        err: expect.stringMatching(message) as string,
      });
  });

  it('works without the list as on GitHub, and says so', async () => {
    const folder = project({ names: null });
    const { code, out } = await script(folder, 'search.ts', ['--general']);
    expect(code).toBe(0);
    expect(out).toContain('Private names were not searched.');
    commit(folder, 'x', { 'log.txt': home });
    expect((await script(folder, 'search.ts', ['--general'])).code).toBe(1);
  });
});
