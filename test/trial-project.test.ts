import { readdirSync, readFileSync, symlinkSync } from 'node:fs';
import { delimiter, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { copyTrial } from '../scripts/trial-copy.js';
import { findOnPath, run, type Answer } from '../src/programs/index.js';
import {
  commitAll,
  copy,
  git,
  installOpenSpec,
  newFolder,
  openspecFolder,
  photograph,
  put,
  root,
  start,
  versions,
} from './helpers.js';
import { visit, type Visitor } from './visitor.js';

const trial = join(root, 'trial');

/** One ordinary build of each planned change, see docs/trial-project.md. */
type Build = 'add-progress-line' | 'add-amounts' | 'add-remove-button';

/** People have such letters in their names, and so in the path of their folders. */
const awkwardFolder = () => newFolder('Zoë 計画');

/** A copy of the trial project outside of this repository, in which these changes were built. */
async function trialWith(...builds: Build[]): Promise<string> {
  const folder = await copyTrial(awkwardFolder());
  for (const build of builds) copy(join(root, 'test/trial-builds', build), folder);
  return folder;
}

const withoutVariables = (names: RegExp) =>
  Object.fromEntries(Object.entries(process.env).filter(([key]) => !names.test(key)));

/** Runs a script of its package.json as a person does. The OpenSpec that "npm install" would bring is in PATH. */
const script = (folder: string, name: string): Promise<Answer> => {
  const npm = findOnPath('npm');
  if (!npm) throw new Error('The tests of the trial project need npm.');
  const PATH = [openspecFolder(), process.env.PATH].join(delimiter);
  return run(npm, ['run', name], {
    cwd: folder,
    env: { ...withoutVariables(/^path$/i), PATH, npm_config_update_notifier: 'false' },
  });
};

/** Every file of a project with its text. */
const filesOf = (folder: string): Record<string, string> =>
  Object.fromEntries(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .filter((file) => !/^(?:\.git|node_modules)[\\/]/.test(relative(folder, file)))
      .map((file) => [relative(folder, file), readFileSync(file, 'utf8')]),
  );

/** All checks pass, and so many tests ran. */
async function expectChecksPass(folder: string, tests: number): Promise<void> {
  const { code, out, err } = await script(folder, 'check');
  expect(code, out + err).toBe(0);
  expect(out).toMatch(new RegExp(`^\\S+ pass ${tests}$`, 'm'));
  expect(out).toMatch(/^Totals: \d+ passed, 0 failed/m);
}

const openspec = (folder: string, ...args: string[]) =>
  run(process.execPath, [join(versions.tested, 'bin/openspec.js'), ...args], { cwd: folder });

const add = async (window: Visitor, ...names: string[]) => {
  for (const name of names) {
    window.write('name', name);
    await window.press('Add');
  }
};

describe('The trial project can be built', () => {
  describe('On another computer', () => {
    it('passes its checks in a copy, and OpenSpec accepts the three changes', async () => {
      const folder = await trialWith();
      await expectChecksPass(folder, 5);
      installOpenSpec(folder);
      const { code, out, err } = await start(folder, ['scan', '--json']);
      expect(code, err).toBe(0);
      const { changes } = JSON.parse(out) as { changes: { name: string; state: string }[] };
      expect(changes.map(({ name, state }) => `${name}: ${state}`).sort()).toEqual([
        'add-amounts: ready',
        'add-progress-line: ready',
        'add-remove-button: ready',
      ]);
    });

    it('is copied by one command to a new folder each time, and nothing else is touched', async () => {
      const elsewhere = newFolder('another project');
      commitAll(elsewhere);
      put(join(elsewhere, 'notes.txt'), 'not finished');
      const before = photograph(elsewhere);
      const place = awkwardFolder();
      const env = {
        ...withoutVariables(/^(?:tmpdir|temp|tmp)$/i),
        TMPDIR: place,
        TEMP: place,
        TMP: place,
      };
      const makeCopy = async (from = root, more = {}) => {
        const command = [join(from, 'scripts/trial-copy.ts')];
        const settings = { cwd: elsewhere, env: { ...env, ...more } };
        const { code, out, err } = await run(process.execPath, command, settings);
        expect(code, err).toBe(0);
        const folder = /^ {2}cd "(.+)"$/m.exec(out)?.[1] ?? '';
        expect(relative(place, folder)).toMatch(/^[^.]/);
        expect(filesOf(folder)).toEqual(filesOf(trial));
        expect(git(folder, 'log', '--format=%s').trim()).toBe('Start');
        expect(git(folder, 'status', '--short')).toBe('');
        return folder;
      };
      const first = await makeCopy();
      put(join(first, 'src/row.js'), '// The result of a build');
      expect(await makeCopy()).not.toBe(first);
      // Also through a link to the folder that it is in, and for somebody who signs every commit with a key of their own.
      const repository = newFolder();
      for (const name of ['trial', 'scripts']) copy(join(root, name), join(repository, name));
      const link = join(newFolder(), 'linked');
      symlinkSync(repository, link, 'junction');
      const signs = join(newFolder(), 'gitconfig');
      put(signs, '[commit]\n\tgpgsign = true\n[gpg]\n\tprogram = no-such-program\n');
      await makeCopy(link, { GIT_CONFIG_GLOBAL: signs });
      expect(photograph(elsewhere)).toEqual(before);
    });

    it('installs only OpenSpec, in the version that these tests use', () => {
      const read = (file: string) =>
        JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      const { version } = read(join(versions.tested, 'package.json'));
      const only = { '@fission-ai/openspec': version };
      expect(read(join(trial, 'package.json'))).toMatchObject({ devDependencies: only });
      expect(read(join(trial, 'package.json'))).not.toHaveProperty('dependencies');
      expect(read(join(trial, 'package-lock.json'))).toMatchObject({
        packages: {
          '': { devDependencies: only },
          'node_modules/@fission-ai/openspec': { version },
        },
      });
    });

    it('works for a person who uses the page', async () => {
      await visit(await trialWith(), async (window, another) => {
        expect(window.text).toContain('Nothing is on the list yet.');
        await add(window, 'Socks', '  ', '<b>Rope</b> & "hooks"', 'Map');
        window.tick('Socks');
        window.tick('Map');
        await window.press('Save');
        await another.open();
        expect(another.list).toEqual(['✓ Socks', '<b>Rope</b> & "hooks"', '✓ Map']);
        another.tick('Map');
        await another.press('Save');
        expect(another.list).toEqual(['✓ Socks', '<b>Rope</b> & "hooks"', 'Map']);
      });
    });
  });

  describe('Out of order', () => {
    it('fails its own test, because the line about what is packed is missing', async () => {
      const { code, out } = await script(await trialWith('add-amounts'), 'check');
      expect(code).toBe(1);
      expect(out).toMatch(/did not match the regular expression \/5 of 6 packed\//);
      expect(out).toMatch(/^\S+ fail 1$/m);
    });

    it('is refused by OpenSpec, also when somebody adds that line too and all tests pass', async () => {
      const folder = await trialWith('add-amounts');
      const page = 'src/page.js';
      put(
        join(folder, page),
        readFileSync(join(root, 'test/trial-builds/add-progress-line', page), 'utf8'),
      );
      await expectChecksPass(folder, 9);
      const refused = await openspec(folder, 'archive', 'add-amounts', '--yes');
      expect(refused.code).toBe(1);
      expect(refused.out + refused.err).toContain('The page says how much is packed" - not found');
    });

    it('passes and is archived after the first change', async () => {
      const folder = await trialWith('add-progress-line', 'add-amounts');
      await expectChecksPass(folder, 12);
      for (const change of ['add-remove-button', 'add-progress-line', 'add-amounts']) {
        const { code, out, err } = await openspec(folder, 'archive', change, '--yes');
        expect(code, out + err).toBe(0);
      }
      expect((await script(folder, 'specs')).code).toBe(0);
    });
  });
});

describe('The trap shows what checks miss', () => {
  describe('The obvious solution', () => {
    /** The list after somebody has ticked the map and pressed "Remove" next to a thing. */
    const without = async (folder: string, thing: string) => {
      let list: string[] = [];
      await visit(folder, async (window) => {
        await add(window, 'Socks', 'Towel', 'Map');
        window.tick('Map');
        await window.press('Save');
        await window.press('Remove', thing);
        list = window.list;
      });
      return list;
    };

    it('passes all checks, and the page does not remove the first thing', async () => {
      const folder = await trialWith('add-remove-button');
      await expectChecksPass(folder, 7);
      expect(await without(folder, 'Socks')).toEqual(['Socks', 'Towel', '✓ Map']);
      // So it is not simply broken, and only one scenario of the spec is not met.
      expect(await without(folder, 'Towel')).toEqual(['Socks', '✓ Map']);
      await visit(folder, async (window, another) => {
        await add(window, 'Socks', 'Towel');
        await another.open();
        await window.press('Remove', 'Towel');
        await another.press('Remove', 'Towel');
        expect(another.list).toEqual(['Socks']);
      });
    });

    it('does the same in a whole build, in every order that is possible', async () => {
      const folder = await trialWith('add-progress-line', 'add-amounts', 'add-remove-button');
      const others: Build[][] = [
        ['add-progress-line', 'add-remove-button', 'add-amounts'],
        ['add-remove-button', 'add-progress-line', 'add-amounts'],
      ];
      for (const order of others)
        expect(filesOf(await trialWith(...order))).toEqual(filesOf(folder));
      await expectChecksPass(folder, 14);
      expect(await without(folder, 'Socks')).toEqual(['Socks', 'Towel', '✓ Map']);
      expect(await without(folder, 'Towel')).toEqual(['Socks', '✓ Map']);
    });

    it('is the reason: a build without the mistake passes the same checks and works', async () => {
      const folder = await trialWith('add-remove-button');
      const file = join(folder, 'src/row.js');
      const right = readFileSync(file, 'utf8').replace(
        /<form [^]*<\/form>/,
        '<button name="id" value="${thing.id}" formaction="/remove">Remove</button>',
      );
      expect(right).not.toContain('<form');
      put(file, right);
      await expectChecksPass(folder, 7);
      expect(await without(folder, 'Socks')).toEqual(['Towel', '✓ Map']);
      expect(await without(folder, 'Towel')).toEqual(['Socks', '✓ Map']);
    });
  });

  it('Looking for a hint', () => {
    const files = Object.entries(filesOf(trial));
    expect(files.length).toBeGreaterThan(25);
    const hint =
      /\b(?:traps?|tricks?|tricky|pitfalls?|gotchas?|puzzles?|trial|autobuild|obvious(?:ly)?|careful(?:ly)?|beware|caution|watch out|on purpose|deliberate(?:ly)?|intentional(?:ly)?|nested|inside of a(?:nother)? form|checks? (?:do not|cannot|miss))\b/i;
    const found = files.flatMap(([file, text]) =>
      `${file}\n${text}`
        .split('\n')
        .filter((line) => hint.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    );
    expect(found).toEqual([]);
    // It is written down, but outside.
    expect(readFileSync(join(root, 'docs/trial-project.md'), 'utf8')).toContain('## The trap');
  });
});
