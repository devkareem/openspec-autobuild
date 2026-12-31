// Turns the Markdown of docs/ into pages. The files themselves are written for GitHub and stay as they are.
import { existsSync } from 'node:fs';
import { basename, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineHastPlugin } from 'satteri';
import { REPOSITORY } from './repository.ts';

/** docs/PRODUCT.md is the page /docs/product/. */
export const pageOf = (file: string) => basename(file, '.md').toLowerCase();
/** How a document is called in the repository: docs/PRODUCT.md. */
export const nameOf = (file: string) => relative(REPOSITORY, file).replaceAll('\\', '/');

const isAddress = (link: string) => /^[a-z][a-z\d+.-]*:|^\/\//i.test(link);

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
        const target = resolve(folder, decodeURI(path));
        if (!path.endsWith('.md') || dirname(target) !== folder || !existsSync(target)) return;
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
      filter: ['img'],
      visit(node, context) {
        const { src } = node.properties;
        if (typeof src !== 'string' || !context.fileURL || isAddress(src)) return;
        const file = fileURLToPath(context.fileURL);
        if (!existsSync(resolve(dirname(file), decodeURI(src))))
          throw new Error(
            `${nameOf(file)}: the picture "${src}" is not there. Correct its name, or add the file.`,
          );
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
