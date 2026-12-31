import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkPages } from '../../site/checks/pages.ts';
import { findOnPath, run } from '../../src/programs/index.js';
import { put, root } from '../helpers.js';
import { build, dist, edit, read, website } from './website.js';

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
    put(
      join(folder, 'docs/BROKEN.md'),
      '# Broken\n\nSee [one](GONE.md), [two](PRODUCT.md#nowhere) and [three](../README.md).\n\n<img src="raw.png" alt="">\n',
    );
    const { code, err } = await build(folder);
    expect(code).toBe(1);
    expect(err).toContain('The website was not built:');
    for (const link of ['GONE.md', 'PRODUCT.md#nowhere', '../README.md'])
      expect(err).toContain(`- docs/BROKEN.md: the link "${link}" leads to a `);
    expect(err).toContain('- docs/BROKEN.md: the file "raw.png" is not there.');
  });

  it('A broken link: a picture that is not there', async () => {
    const folder = website();
    put(join(folder, 'docs/BROKEN.md'), '# Broken\n\n![A picture](pictures/gone.png)\n');
    const { code, err } = await build(folder);
    expect(code).toBe(1);
    expect(err).toContain('docs/BROKEN.md: the picture "pictures/gone.png" is not there.');
  });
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

describe('The package of the program', () => {
  it('has nothing of the website', async () => {
    const { dependencies } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
    };
    expect(Object.keys(dependencies ?? {})).toEqual([]);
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
