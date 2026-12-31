// A real browser and a small server for the tests of the finished pages.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { chromium, type Browser } from 'playwright-core';

export type { Browser, BrowserContext, Page } from 'playwright-core';

/** The program that searches a page for what keeps people from using it. */
export const AXE = createRequire(import.meta.url).resolve('axe-core');

/** A busy computer may be slow, and that is no failure. So this only ends what hangs. */
export const LONGEST = 240_000;

/**
 * Starts the browser that is installed. Linux is different: a computer for tests has none, and nobody may
 * install one there. So a package brings one along, with the libraries that it needs.
 */
export async function openBrowser(folder: string): Promise<Browser> {
  if (process.platform === 'linux') {
    // The package unpacks into the temporary folder, and takes what is there already. Two tests at the same
    // time would get half a browser, so each has a folder of its own.
    mkdirSync(folder, { recursive: true });
    process.env.TMPDIR = folder;
    const {
      default: packed,
      inflate,
      setupLambdaEnvironment,
    } = await import('@sparticuz/chromium');
    const files = join(
      dirname(createRequire(import.meta.url).resolve('@sparticuz/chromium')),
      '../bin',
    );
    await inflate(join(files, 'al2023.tar.br'));
    setupLambdaEnvironment(join(folder, 'al2023/lib'));
    const executablePath = await packed.executablePath();
    // Its settings name the fonts in /tmp. Without any font, a page has no letters and no height.
    writeFileSync(
      join(folder, 'fonts/fonts.conf'),
      `<?xml version="1.0"?><fontconfig><dir>${folder}/fonts</dir><cachedir>${folder}/cache</cachedir></fontconfig>`,
    );
    return chromium.launch({
      executablePath,
      // It opens only pages of this website, and its own protection needs rights that a container has not.
      args: ['--no-sandbox', '--no-zygote'],
      timeout: LONGEST,
    });
  }
  for (const channel of ['chrome', 'msedge'])
    try {
      return await chromium.launch({ channel, timeout: LONGEST });
    } catch (error) {
      if (!String(error).includes('is not found')) throw error;
    }
  throw new Error(
    'The tests of the website need Chrome or Edge on this computer. Install one of them.',
  );
}

const TYPES: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

/** Gives out a folder on this computer only, the way GitHub Pages does. */
export async function serve(folder: string): Promise<{ address: string; close: () => void }> {
  const root = resolve(folder);
  const server = createServer((request, response) => {
    const path = decodeURI((request.url ?? '/').replace(/[?#].*$/s, ''));
    let file = join(root, path);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!(file + sep).startsWith(root + sep) || !existsSync(file)) {
      response.writeHead(404).end('There is no such page.');
      return;
    }
    response
      .writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
      .end(readFileSync(file));
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  const { port } = server.address() as AddressInfo;
  return {
    address: `http://127.0.0.1:${port}`,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
