import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkPages } from '../../site/checks/pages.ts';
import { newFolder, put } from '../helpers.js';

/** A small finished website. */
function pages(files: Record<string, string>): string {
  const folder = newFolder('pages');
  for (const [name, text] of Object.entries(files)) put(join(folder, name), text);
  return folder;
}
const document = (name: string, text: string) =>
  `<main data-document="docs/${name}.md">${text}</main>`;

describe('The search for links that lead nowhere', () => {
  it('finds nothing in a whole website', () => {
    const folder = pages({
      'index.html': `<link rel="stylesheet" href="/look.css"><a href="docs/plan/">a</a><a href='/docs/plan/#later'>b</a>
        <a href="#here">c</a><h2 id="here">d</h2><img src="docs/a%20picture.png?x=1" srcset="docs/a%20picture.png 2x">
        <a href="https://example.com/x">e</a><a href="//example.com">f</a><a href="mailto:somebody@example.com">g</a>
        <img src="data:image/png;base64,AAAA"><a href="docs/a%20picture.png">h</a><a name="no address">i</a>`,
      'docs/plan/index.html': document(
        'PLAN',
        '<h2 id="later">Later</h2><a href="../../">a</a><a href="../../index.html#here">b</a>',
      ),
      'docs/a picture.png': 'picture',
      'look.css': '@font-face{src:url("fonts/a.woff2") format("woff2")}',
      'fonts/a.woff2': 'font',
    });
    expect(checkPages(folder)).toEqual([]);
  });

  it('names the document and the link', () => {
    const folder = pages({
      'index.html': '<a href="/gone/">a</a>',
      'docs/plan/index.html': document(
        'PLAN',
        `<h2 id="later">Later</h2><a href="MISSING.md">a</a><a data-link="PLAN.md#sooner" href="../plan/#sooner">b</a>
         <img alt="a > b" src="pictures/gone.png"><a href="../../../outside.txt">c</a><a href="#nowhere">d</a>
         <a href="50%.html">e</a><a href="#50%">f</a><img src="pictures/there.PNG">`,
      ),
      'docs/plan/pictures/there.png': 'picture',
      'docs/empty/a.txt': 'A folder without a page.',
      'docs/other/index.html': '<a href="../empty/">a</a>',
    });
    const page =
      'leads to a page that is not on the website. Correct it, or link to a full address.';
    const advice = 'In a document, a link works as [words](address), and not as HTML.';
    const file =
      'is not on the website. Correct its name, or add it. In a document, a picture works as ![words](address), and not as HTML.';
    const heading = 'leads to a heading that is not there. Correct what is behind the #.';
    expect(checkPages(folder).sort()).toEqual([
      `docs/PLAN.md: the file "pictures/gone.png" ${file}`,
      `docs/PLAN.md: the file "pictures/there.PNG" ${file}`,
      `docs/PLAN.md: the link "#50%" ${heading}`,
      `docs/PLAN.md: the link "#nowhere" ${heading}`,
      `docs/PLAN.md: the link "../../../outside.txt" ${page} ${advice}`,
      `docs/PLAN.md: the link "50%.html" ${page} ${advice}`,
      `docs/PLAN.md: the link "MISSING.md" ${page} ${advice}`,
      `docs/PLAN.md: the link "PLAN.md#sooner" ${heading}`,
      `docs/other/index.html: the link "../empty/" ${page}`,
      `index.html: the link "/gone/" ${page}`,
    ]);
  });

  it('finds what a page would load from another server', () => {
    const folder = pages({
      'index.html': `<script src="https://example.com/count.js"></script><img src="//example.com/a.gif">
        <link rel="preconnect" href="https://example.com"><img src="a.png" srcset="https://example.com/b.png 2x">
        <p style="background:url('https://example.com/c.png')"></p><video poster="https://example.com/d.png"></video>`,
      'a.png': 'picture',
      'look.css':
        '@import "https://example.com/e.css";a{background:url(https://example.com/f.png)}',
    });
    const said = checkPages(folder);
    expect(said).toHaveLength(8);
    for (const one of said)
      expect(one).toMatch(/comes from another server\. Put the file into the website\.$/);
  });

  it('works below a path too, as GitHub Pages has it', () => {
    const files = {
      'index.html':
        '<a href="/some-name/docs/">a</a><a href="docs/">b</a><a href="/some-name/">c</a>',
      'docs/index.html': '<a href="../">a</a>',
    };
    expect(checkPages(pages(files), '/some-name/')).toEqual([]);
    // A link that forgot the path works at home and is broken there.
    expect(
      checkPages(pages({ ...files, 'index.html': '<a href="/docs/">a</a>' }), '/some-name/'),
    ).toEqual([
      'index.html: the link "/docs/" leads to a page that is not on the website. Correct it, or link to a full address.',
    ]);
  });
});
