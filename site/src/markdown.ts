// Turns the Markdown of docs/ into pages. The files themselves are written for GitHub and stay as they are.
import { existsSync, readdirSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineHastPlugin } from 'satteri';
import { REPOSITORY } from './repository.ts';

/** docs/PRODUCT.md is the page /docs/product/. */
export const pageOf = (file: string) => basename(file, '.md').toLowerCase();
/** How a document is called in the repository: docs/PRODUCT.md. */
export const nameOf = (file: string) => relative(REPOSITORY, file).replaceAll('\\', '/');

const isAddress = (link: string) => /^[a-z][a-z\d+.-]*:|^\/\//i.test(link);

/**
 * If a file is there with exactly this name. Windows and macOS also find product.md when it is called
 * PRODUCT.md, and GitHub does not.
 */
function isThere(folder: string, path: string): boolean {
  const [first = '', ...rest] = path.split('/');
  if (first === '.' || first === '..')
    return rest.length > 0 && isThere(join(folder, first), rest.join('/'));
  if (!existsSync(folder) || !readdirSync(folder).includes(first)) return false;
  return !rest.length || isThere(join(folder, first), rest.join('/'));
}

export const documents = defineHastPlugin({
  name: 'documents',
  element: [
    {
      // A link to another document leads to its page. One that leads nowhere stays, and ../checks/pages.ts
      // finds it in the finished page.
      filter: ['a'],
      visit(node, context) {
        const { href } = node.properties;
        if (typeof href !== 'string' || !context.fileURL || isAddress(href)) return;
        const [path = '', anchor] = href.split('#');
        const folder = dirname(fileURLToPath(context.fileURL));
        const name = decodeURI(path);
        const target = join(folder, name);
        if (!name.endsWith('.md') || dirname(target) !== folder || !isThere(folder, name)) return;
        context.setProperty(
          node,
          'href',
          `../${pageOf(target)}/${anchor === undefined ? '' : `#${anchor}`}`,
        );
        // For the message, when the document has no such heading.
        context.setProperty(node, 'data-link', href);
      },
    },
    {
      // One that is not there would end the build with an error from inside of Astro. Without its help, the
      // picture stays as it was written, and ../checks/pages.ts finds it too.
      filter: ['img'],
      visit(node, context) {
        const { src } = node.properties;
        if (typeof src !== 'string' || !context.fileURL || isAddress(src)) return;
        const name = decodeURI(src);
        if (!isThere(dirname(fileURLToPath(context.fileURL)), name))
          context.data.astro?.localImagePaths.delete(name);
      },
    },
    {
      // On a phone, each row of a table becomes a small card, and each cell says what it is about. The roles
      // keep it a table for a screen reader.
      filter: ['table'],
      visit(node, context) {
        context.setProperty(node, 'role', 'table');
        const titles: string[] = [];
        for (const part of node.children) {
          if (part.type !== 'element') continue;
          context.setProperty(part, 'role', 'rowgroup');
          for (const row of part.children) {
            if (row.type !== 'element') continue;
            context.setProperty(row, 'role', 'row');
            row.children
              .filter((cell) => cell.type === 'element')
              .forEach((cell, index) => {
                if (cell.tagName === 'th') titles.push(context.textContent(cell).trim());
                else context.setProperty(cell, 'data-title', titles[index] ?? '');
                context.setProperty(cell, 'role', cell.tagName === 'th' ? 'columnheader' : 'cell');
              });
          }
        }
      },
    },
  ],
});
