// Opens the finished website in a real browser, the way visitors do.
import {
  LONGEST,
  openBrowser,
  serve,
  type Browser,
  type BrowserContext,
  type Page,
} from '../../site/checks/browser.ts';
import { newFolder } from '../helpers.js';
import { build, dist } from './website.js';

export type Options = Parameters<Browser['newContext']>[0];

export interface Website {
  address: string;
  /** Opens pages like one visitor, and forgets the visitor afterward. */
  visit: <T>(options: Options, look: (page: Page, all: BrowserContext) => Promise<T>) => Promise<T>;
  close: () => Promise<void>;
}

/** Builds the website of a copy and opens it. */
export async function openWebsite(folder: string): Promise<Website> {
  const { code, err } = await build(folder);
  if (code !== 0 || err) throw new Error(`The website was not built: ${err}`);
  const site = await serve(dist(folder));
  const browser = await openBrowser(newFolder('browser')).catch((error: unknown) => {
    site.close();
    throw error;
  });
  return {
    address: site.address,
    visit: async (options, look) => {
      const context = await browser.newContext({ baseURL: site.address, ...options });
      context.setDefaultTimeout(LONGEST);
      try {
        return await look(await context.newPage(), context);
      } finally {
        await context.close();
      }
    },
    close: async () => {
      await browser.close();
      site.close();
    },
  };
}

export const size = (width: number) => ({ width, height: 800 });
export const PHONE = {
  viewport: size(360),
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};

export const fontsAreThere = (page: Page) =>
  page.evaluate('document.fonts.ready.then(() => undefined)');
export const sideways = (page: Page) =>
  page.evaluate<number>(
    'document.documentElement.scrollWidth - document.documentElement.clientWidth',
  );
