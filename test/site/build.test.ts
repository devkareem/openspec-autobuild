import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LONGEST } from '../../site/checks/browser.ts';
import { checkPages } from '../../site/checks/pages.ts';
import { findOnPath, run } from '../../src/programs/index.js';
import { put, root } from '../helpers.js';
import { build, command, dist, edit, PATH, read, start, website } from './website.js';

/** The smallest picture there is: one white point. */
function putPicture(folder: string, name: string): void {
  mkdirSync(folder, { recursive: true });
  const bytes = '47494638396101000100800000ffffff0000002c00000000010001000002024401003b';
  writeFileSync(join(folder, name), Buffer.from(bytes, 'hex'));
}

describe('Documents have one source', () => {
  it('A corrected sentence', async () => {
    const folder = website();
    expect(readFileSync(join(folder, 'docs/PRODUCT.md'), 'utf8')).toContain(
      'a coding agent that can run',
    );
    edit(
      folder,
      'docs/PRODUCT.md',
      'a coding agent that can run',
      'a "helper" -- one that can run',
    );
    // A new document gets its page and its place in the list by itself, with links and pictures that are there.
    put(
      join(folder, 'docs/NEW.md'),
      '# A new page\n\nSee [the plan](PRODUCT.md), [its words](./PRODUCT.md#words) and [below](#more).\n\n![One point](pictures/point%201.gif)\n\n## More\n',
    );
    putPicture(join(folder, 'docs/pictures'), 'point 1.gif');
    const { code, err, out } = await build(folder);
    expect(err + out).toBe('The website is in site/dist. To look at it: pnpm site:preview\n');
    expect(code).toBe(0);
    // As it was written, also the quotes and the dashes.
    expect(read(folder, 'docs/product/index.html')).toMatch(
      /a (?:"|&quot;|&#34;)helper(?:"|&quot;|&#34;) -- one that can run/,
    );
    const page = read(folder, 'docs/new/index.html');
    expect(page).toContain('href="../product/"');
    expect(page).toContain('href="../product/#words"');
    expect(page).toMatch(/<img[^>]+alt="One point"/);
    expect(read(folder, 'docs/index.html')).toMatch(/href="\/docs\/new\/"[^>]*>A new page</);
    expect(checkPages(dist(folder))).toEqual([]);
  });

  it('A broken link', async () => {
    const folder = website();
    // A good website from an earlier build.
    put(join(dist(folder), 'index.html'), 'old');
    put(
      join(folder, 'docs/BROKEN.md'),
      `# Broken

See [one](GONE.md), [two](PRODUCT.md#nowhere), [three](../README.md) and [four](product.md).

![A picture](pictures/gone.png) ![Another one](pictures/THERE.gif)

<img src="pictures/there.gif" alt="There"> <a href="PRODUCT.md">five</a> <a href="50%.html">six</a>
`,
    );
    putPicture(join(folder, 'docs/pictures'), 'there.gif');
    const { code, err } = await build(folder);
    expect(code).toBe(1);
    // One line for each mistake, and nothing else, such as where in the code it was found.
    const page =
      'leads to a page that is not on the website. Correct it, or link to a full address. In a document, a link works as [words](address), and not as HTML.';
    const file =
      'is not on the website. Correct its name, or add it. In a document, a picture works as ![words](address), and not as HTML.';
    expect(err.trimEnd().split('\n').sort()).toEqual(
      [
        'The website was not built:',
        `- docs/BROKEN.md: the link "GONE.md" ${page}`,
        '- docs/BROKEN.md: the link "PRODUCT.md#nowhere" leads to a heading that is not there. Correct what is behind the #.',
        `- docs/BROKEN.md: the link "../README.md" ${page}`,
        // Windows does not look at capital letters, and GitHub does.
        `- docs/BROKEN.md: the link "product.md" ${page}`,
        `- docs/BROKEN.md: the link "PRODUCT.md" ${page}`,
        `- docs/BROKEN.md: the link "50%.html" ${page}`,
        `- docs/BROKEN.md: the file "pictures/gone.png" ${file}`,
        `- docs/BROKEN.md: the file "pictures/THERE.gif" ${file}`,
        `- docs/BROKEN.md: the file "pictures/there.gif" ${file}`,
      ].sort(),
    );
    // Neither the old pages, which are not what the documents say, nor the broken ones.
    expect(existsSync(dist(folder))).toBe(false);
    const shown = await command(folder, 'site:preview');
    expect(shown).toEqual({
      code: 1,
      out: '',
      err: 'There is no finished website in site/dist. Build it first: pnpm site:build\n',
    });
  });

  // With its own expect. The shared one forgets which test is running as soon as another one ends.
  it('shows a changed and a new document while somebody writes', async ({ expect }) => {
    const folder = website();
    const { address, stop } = await start(folder, 'site:dev');
    try {
      const page = async (path: string) => (await fetch(address + path)).text();
      const soon = { timeout: LONGEST, interval: 200 };
      await expect.poll(() => page('/docs/product/'), soon).toContain('In one sentence');
      edit(folder, 'docs/PRODUCT.md', 'Working title.', 'A corrected sentence.');
      await expect.poll(() => page('/docs/product/'), soon).toContain('A corrected sentence.');
      put(join(folder, 'docs/NEW.md'), '# A new page\n');
      await expect.poll(() => page('/docs/new/'), soon).toContain('A new page</h1>');
      await expect.poll(() => page('/docs/'), soon).toContain('A new page');
    } finally {
      await stop();
    }
  });
});

describe('Publishing follows the checks: a new address, and nothing is changed elsewhere', () => {
  /** When something was last written next to the packages. The packages themselves are links. */
  const written = () => {
    const packages = join(root, 'site/node_modules');
    return readdirSync(packages)
      .filter((name) => name.startsWith('.') && name !== '.bin')
      .flatMap((name) => [name, ...readdirSync(join(packages, name)).map((one) => join(name, one))])
      .map((name) => `${name} ${statSync(join(packages, name)).mtimeMs}`);
  };

  it.each([PATH, '/another-name/'])(
    'works below %s, and leaves the packages alone',
    async (path) => {
      const folder = website(path);
      const before = written();
      const { code, err } = await build(folder);
      expect(err).toBe('');
      expect(code).toBe(0);
      // Several builds share the packages, such as the tests that run at the same time.
      expect(written()).toEqual(before);
      expect(read(folder, 'index.html')).toContain(`href="${path}docs/"`);
      expect(checkPages(dist(folder), path)).toEqual([]);
      expect(checkPages(dist(folder), '/')).not.toEqual([]);
    },
  );
});

describe('Each step names what it shows', () => {
  it('A requirement is gone', async () => {
    const folder = website();
    edit(
      folder,
      'openspec/specs/project-scan/spec.md',
      '### Requirement: Readiness is explained',
      '### Requirement: Readiness is shown',
    );
    const { code, err } = await build(folder);
    expect(code).toBe(1);
    expect(err).toContain(
      'The step "Scan" of the scene "A whole run, from your plan to your branch" shows the requirement "Readiness is explained" of project-scan',
    );
  });
});

/** The packages in a list of packages: those that are installed with it, and those only for the work on it. */
function packagesIn(folder: string) {
  const { dependencies = {}, devDependencies = {} } = JSON.parse(
    readFileSync(join(root, folder, 'package.json'), 'utf8'),
  ) as Partial<Record<'dependencies' | 'devDependencies', Record<string, string>>>;
  return { installed: Object.keys(dependencies), others: Object.keys(devDependencies) };
}

/** The packages that the program imports, apart from its tests. */
function imported(): string[] {
  const files = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' });
  const texts = files
    .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    .map((name) => readFileSync(join(root, 'src', name), 'utf8'));
  // Such a line begins with one of these, also as the last line of a long list of names.
  const line = /^(?:(?:import|export|\}).* from|import) '((?!node:)[\w@][\w@/.-]*)';$/gm;
  const names = texts.flatMap((text) =>
    [...text.replaceAll('\r', '').matchAll(line)].map(([, name = '']) =>
      name
        .split('/')
        .slice(0, name.startsWith('@') ? 2 : 1)
        .join('/'),
    ),
  );
  return [...new Set(names)].sort();
}

describe('The package of the program', () => {
  it('has nothing of the website', async () => {
    // Whoever installs the program gets exactly what it uses.
    const { installed } = packagesIn('.');
    expect(installed.toSorted()).toEqual(imported());
    const { installed: some, others } = packagesIn('site');
    expect(installed.filter((name) => [...some, ...others].includes(name))).toEqual([]);
    const pnpm = findOnPath('pnpm') ?? findOnPath('corepack');
    if (!pnpm) throw new Error('The tests need pnpm.');
    const args = [...(pnpm.includes('corepack') ? ['pnpm'] : []), 'pack', '--dry-run', '--json'];
    const { out, code } = await run(pnpm, args, { cwd: root });
    expect(code).toBe(0);
    const { files } = JSON.parse(out.slice(out.indexOf('{'))) as { files: { path: string }[] };
    const names = files.map(({ path }) => path.replaceAll('\\', '/'));
    expect(names).toContain('dist/cli/index.js');
    expect(names.filter((name) => !name.startsWith('dist/')).sort()).toEqual([
      'LICENSE',
      'README.md',
      'package.json',
    ]);
  });
});
