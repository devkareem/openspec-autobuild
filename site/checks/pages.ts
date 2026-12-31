// Reads the finished pages and follows every link in them, also to a heading and to a picture. It asks no
// server, so an address on the internet is only looked at: a page may link to it, and may not load it.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';

const TAG = /<([a-z][\w-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*\/?>/gi;
const ATTRIBUTE = /([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

const plain = (text: string) =>
  text
    .replace(/&quot;|&#(?:34|x22);/gi, '"')
    .replace(/&#(?:39|x27);/gi, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;|&#(?:38|x26);/gi, '&');

interface Tag {
  name: string;
  has: Record<string, string>;
}

export const tagsOf = (html: string): Tag[] =>
  [...html.replace(/<!--.*?-->/gs, '').matchAll(TAG)].map(([, name = '', rest = '']) => ({
    name: name.toLowerCase(),
    has: Object.fromEntries(
      [...rest.matchAll(ATTRIBUTE)].map(([, key = '', one, two, three]) => [
        key.toLowerCase(),
        plain(one ?? two ?? three ?? ''),
      ]),
    ),
  }));

const inStyles = (css: string) =>
  [...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)|@import\s+["']([^"']+)["']/g)].map(
    ([, one, two]) => one ?? two ?? '',
  );

/** What a page loads by itself, without a click. */
function loadedBy({ name, has }: Tag): string[] {
  const { src, srcset, poster, href, data, style } = has;
  return [
    ...[src, poster, name === 'object' ? data : undefined],
    ...(srcset?.split(',').map((one) => one.trim().split(/\s+/)[0]) ?? []),
    ...(['link', 'use', 'image'].includes(name) ? [href, has['xlink:href']] : []),
    ...inStyles(style ?? ''),
  ].filter((one) => one !== undefined && one !== '') as string[];
}

/** A bare "%" is a mistake in a link, and then the link leads nowhere as it is. */
function decoded(link: string): string {
  try {
    return decodeURIComponent(link);
  } catch {
    return link;
  }
}

const isOnInternet = (link: string) => /^(?:https?:)?\/\//i.test(link);
const isInside = (link: string) => /^(?:data|blob):/i.test(link);

/**
 * Says for each link that leads nowhere, and for each file of another server, in which document or page it is.
 * `base` is the path in the address of the website, such as "/openspec-autobuild/".
 */
export function checkPages(folder: string, base = '/'): string[] {
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((name) => statSync(join(folder, name)).isFile())
    .map((name) => name.replaceAll('\\', '/'))
    .sort();
  const pages = new Map(
    files
      .filter((name) => name.endsWith('.html'))
      .map((name) => [name, tagsOf(readFileSync(join(folder, name), 'utf8'))]),
  );
  // Compared by name, because Windows and macOS would also find a file in other capital letters.
  const there = new Set(files);
  const wrong = new Set<string>();

  /** The file behind a link, or nothing. A server gives out index.html for a folder. */
  const target = (from: string, link: string) => {
    const path = decoded(link.replace(/[?#].*$/s, ''));
    if (path === '') return from;
    if (path.startsWith('/') && !path.startsWith(base)) return undefined;
    const full = path.startsWith('/')
      ? path.slice(base.length)
      : posix.join(posix.dirname(from), path);
    return [posix.normalize(full), posix.join(full, 'index.html')].find((name) => there.has(name));
  };
  /** What to do instead, for somebody who wrote a document. */
  const inDocument = (where: string, what: string) =>
    where.endsWith('.md') ? ` In a document, a ${what}, and not as HTML.` : '';

  const load = (where: string, from: string, link: string) => {
    if (isInside(link)) return;
    if (isOnInternet(link))
      wrong.add(`${where}: "${link}" comes from another server. Put the file into the website.`);
    else if (!link.startsWith('#') && target(from, link) === undefined)
      wrong.add(
        `${where}: the file "${link}" is not on the website. Correct its name, or add it.${inDocument(where, 'picture works as ![words](address)')}`,
      );
  };

  for (const [page, tags] of pages) {
    const where = tags.find(({ has }) => has['data-document'])?.has['data-document'] ?? page;
    for (const tag of tags) {
      for (const link of loadedBy(tag)) load(where, page, link);
      const { href } = tag.has;
      if (tag.name !== 'a' || href === undefined || /^[a-z][a-z\d+.-]*:/i.test(href)) continue;
      if (href.startsWith('//')) continue;
      const written = tag.has['data-link'] ?? href;
      const file = target(page, href);
      if (file === undefined) {
        wrong.add(
          `${where}: the link "${written}" leads to a page that is not on the website. Correct it, or link to a full address.${inDocument(where, 'link works as [words](address)')}`,
        );
        continue;
      }
      const anchor = decoded(/#(.*)$/s.exec(href)?.[1] ?? '');
      if (anchor && !pages.get(file)?.some(({ has }) => has.id === anchor))
        wrong.add(
          `${where}: the link "${written}" leads to a heading that is not there. Correct what is behind the #.`,
        );
    }
  }
  for (const name of files.filter((one) => one.endsWith('.css')))
    for (const link of inStyles(readFileSync(join(folder, name), 'utf8'))) load(name, name, link);
  return [...wrong];
}
