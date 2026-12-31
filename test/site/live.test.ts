// Uses the finished website in a real browser, the way visitors do.
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AXE,
  openBrowser,
  serve,
  type Browser,
  type BrowserContext,
  type Page,
} from '../../site/checks/browser.ts';
import { drawStep } from '../../site/src/drawing/draw.ts';
import { objects } from '../../site/src/drawing/objects.ts';
import { look, paint } from '../../site/src/look.ts';
import { main, overview } from '../../site/src/scenes/main.ts';
import { EXAMPLE, labels, words } from '../../site/src/scenes/words.ts';
import { newFolder, put } from '../helpers.js';
import { build, dist, website } from './website.js';

const steps = words.main.steps;
let folder: string;
let browser: Browser | undefined;
let site: { address: string; close: () => void };

/** The name of each page in the address, with the documents as they are now. */
let pages: string[];

beforeAll(async () => {
  folder = website();
  // One step that is built today is only planned in this copy, and the other way around. So the test does
  // not depend on what is built on the day when it runs.
  const requirement = (name: string) => `### Requirement: ${name}\nIt SHALL work.\n`;
  put(join(folder, 'openspec/specs/project-scan/spec.md'), requirement('Readiness is explained'));
  put(
    join(folder, 'openspec/changes/add-list/specs/project-scan/spec.md'),
    `## ADDED Requirements\n\n${requirement('Unfinished changes are listed')}`,
  );
  rmSync(join(folder, 'openspec/changes/add-questions-first'), { recursive: true, force: true });
  put(
    join(folder, 'openspec/specs/questions-first/spec.md'),
    requirement('All changes are read for questions'),
  );
  const { code, err } = await build(folder);
  expect(err).toBe('');
  expect(code).toBe(0);
  pages = [
    '/',
    '/docs/',
    ...readdirSync(join(folder, 'docs'))
      .filter((name) => name.endsWith('.md'))
      .map((name) => `/docs/${name.slice(0, -3).toLowerCase()}/`),
  ];
  expect(pages.length).toBeGreaterThan(4);
  site = await serve(dist(folder));
  browser = await openBrowser(newFolder('browser'));
});

afterAll(async () => {
  // When the build failed, there is neither of them, and only that failure matters.
  if (!browser) return;
  await browser.close();
  site.close();
});

type Options = Parameters<Browser['newContext']>[0];

/** Opens pages like one visitor, and forgets the visitor afterward. */
async function visit<T>(options: Options, look: (page: Page, all: BrowserContext) => Promise<T>) {
  if (!browser) throw new Error('The browser is not open.');
  const context = await browser.newContext({ baseURL: site.address, ...options });
  try {
    return await look(await context.newPage(), context);
  } finally {
    await context.close();
  }
}

const size = (width: number) => ({ width, height: 800 });
const PHONE = { viewport: size(360), deviceScaleFactor: 2, isMobile: true, hasTouch: true };

const fontsAreThere = (page: Page) => page.evaluate('document.fonts.ready.then(() => undefined)');
const sideways = (page: Page) =>
  page.evaluate<number>(
    'document.documentElement.scrollWidth - document.documentElement.clientWidth',
  );

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Shown {
  id: string;
  frame: Rect;
  heading: Rect;
  labels: { text: string; words: Rect; box: Rect; size: number }[];
}
/** Where the picture, its labels and the heading of each step are on the screen. */
const WHERE = `[...document.querySelectorAll('.steps > li')].map((item) => {
  const at = (one) => (({ left, top, right, bottom }) => ({ left, top, right, bottom }))(one.getBoundingClientRect());
  const picture = item.querySelector('svg.part');
  const scale = picture.getBoundingClientRect().width / picture.viewBox.baseVal.width;
  return {
    id: item.id,
    frame: at(picture),
    heading: at(item.querySelector('h3')),
    labels: [...picture.querySelectorAll('.label')].map((label) => {
      const [box, words] = [label.querySelector('rect'), label.querySelector('text')];
      return {
        text: words.textContent,
        words: at(words),
        box: at(box),
        size: parseFloat(getComputedStyle(words).fontSize) * scale,
      };
    }),
  };
})`;

describe('The main scene tells a whole run', () => {
  it('From start to end', async () => {
    await visit({ viewport: size(1280) }, async (page) => {
      await page.goto('/');
      const shown = page.locator('.steps > li');
      expect(await shown.count()).toBe(steps.length);
      expect(steps.length).toBeLessThanOrEqual(10);
      const seen: string[] = [];
      for (const [index, item] of (await shown.all()).entries()) {
        const step = steps[index];
        if (!step) throw new Error('A step has no words.');
        seen.push((/\D+$/.exec(await item.locator('h3').innerText())?.[0] ?? '').trim());
        const text = item.locator('.words p');
        expect(await text.first().innerText()).toBe(step.text.join(' '));
        expect(await item.locator('.changed').innerText()).toBe(`What changed: ${step.changed}`);
        expect(await item.locator('svg:visible').count()).toBe(1);
      }
      // The scan, the questions, the plan, the copy, a build, the checks, a review, a finished change and the
      // dashboard, in this order.
      expect(seen).toEqual([
        'Your project',
        'Scan',
        'Questions first',
        'Your plan',
        'A copy to work in',
        'Build',
        'The program checks',
        'Somebody else reviews',
        'Finished, with pictures',
        'You are back',
      ]);
      const inPicture = (id: string) =>
        page.locator(`#step-${id} svg.whole .label text`).allTextContents();
      expect(await inPicture('back')).toEqual(
        expect.arrayContaining([labels.dashboard, labels.branch, labels.person]),
      );
      expect(await inPicture('finished')).toEqual(
        expect.arrayContaining([labels.dashboard, labels.branch, labels.recipes]),
      );
    });
  });
});

describe('Each step has a still picture', () => {
  it('With a screen reader', async () => {
    for (const options of [{ viewport: size(1280) }, PHONE])
      await visit({ ...options, javaScriptEnabled: false }, async (page) => {
        await page.goto('/');
        for (const [index, step] of steps.entries()) {
          const heard = await page.locator(`#step-${step.id}`).ariaSnapshot();
          const place = [`${index + 1} ${step.title}`, step.text.join(' '), step.changed].map(
            (text) => heard.indexOf(text),
          );
          expect(place, heard).not.toContain(-1);
          expect(place).toEqual(place.toSorted((one, two) => one - two));
          // No picture and none of its parts: they would be a list of names without a story.
          expect(heard).not.toMatch(/- (?:img|graphics|image|figure|group)/);
          const drawing = main.steps[index];
          if (!drawing) throw new Error('A step has no picture.');
          const spoken = [step.title, ...step.text, step.changed].join(' ');
          for (const { text } of drawStep(main, drawing, 'whole').labels)
            if (!spoken.includes(text)) expect(heard).not.toContain(text);
        }
      });
  });
});

describe('Scenes can be read on a phone', () => {
  it('The step with the most objects', async () => {
    await visit(PHONE, async (page) => {
      await page.goto('/');
      await fontsAreThere(page);
      expect(await sideways(page)).toBe(0);
      expect(await page.locator('.steps svg.whole:visible').count()).toBe(0);
      const shown = await page.evaluate<Shown[]>(WHERE);
      expect(shown.map(({ id }) => id)).toEqual(steps.map(({ id }) => `step-${id}`));
      for (const { id, frame, heading, labels: found } of shown) {
        expect(found.length, id).toBeGreaterThan(0);
        for (const { text, words: letters, box, size: high } of found) {
          expect(high, text).toBeGreaterThanOrEqual(13);
          // The letters are inside of their box, and the box inside of the picture.
          for (const [inner, outer] of [
            [letters, box],
            [box, frame],
          ] as const) {
            expect(inner.left, text).toBeGreaterThanOrEqual(outer.left - 0.5);
            expect(inner.right, text).toBeLessThanOrEqual(outer.right + 0.5);
          }
          expect(box.top, text).toBeGreaterThanOrEqual(frame.top - 0.5);
          expect(box.bottom, text).toBeLessThanOrEqual(frame.bottom + 0.5);
        }
        for (const [index, one] of found.entries())
          for (const two of found.slice(index + 1))
            expect(
              one.box.left < two.box.right &&
                two.box.left < one.box.right &&
                one.box.top < two.box.bottom &&
                two.box.top < one.box.bottom,
              `${one.text} covers ${two.text}`,
            ).toBe(false);
        // The text is below the picture.
        expect(heading.top, id).toBeGreaterThanOrEqual(frame.bottom);
      }
      const plan = await page.locator('#step-plan svg.part .label text').allTextContents();
      expect(plan).toEqual(
        expect.arrayContaining([
          labels.recipes,
          labels.groceries,
          labels.photos,
          labels.sharing,
          labels.approved,
        ]),
      );
    });
  });

  it('every thing is drawn inside of its own column, on which the order from back to front relies', async () => {
    // Each thing with every mark that it has in a scene.
    const drawings = new Map<string, string>();
    for (const { things } of [overview, ...main.steps])
      for (const { kind, mark } of things) {
        const { draw, high } = objects[kind];
        const name = `${kind} ${mark ?? ''}`.trim();
        drawings.set(
          name,
          `<g class="kind" data-name="${name}" data-high="${high}">${draw(mark)}</g>`,
        );
      }
    expect(new Set([...drawings.keys()].map((name) => name.split(' ')[0])).size).toBe(
      Object.keys(objects).length,
    );
    await visit({}, async (page) => {
      await page.setContent(
        `<style>${paint()}</style><svg viewBox="-60 -140 120 200">${[...drawings.values()].join('')}</svg>`,
      );
      const boxes = await page.evaluate<
        { name: string; high: number; x: number; y: number; w: number; h: number }[]
      >(
        `[...document.querySelectorAll('.kind')].map((one) => {
          const { x, y, width, height } = one.getBBox();
          return { name: one.dataset.name, high: Number(one.dataset.high), x, y, w: width, h: height };
        })`,
      );
      expect(boxes).toHaveLength(drawings.size);
      for (const { name, high, x, y, w, h } of boxes) {
        expect(x, name).toBeGreaterThanOrEqual(-40);
        expect(x + w, name).toBeLessThanOrEqual(40);
        expect(y + h, name).toBeLessThanOrEqual(41);
        // A label stands above this height, so nothing may be higher.
        expect(20 - high, name).toBeLessThanOrEqual(y);
      }
    });
  });
});

describe('Each step names what it shows', () => {
  it('Not built yet', async () => {
    await visit({ viewport: size(1280), javaScriptEnabled: false }, async (page) => {
      await page.goto('/');
      const states: string[] = [];
      for (const { id, shows } of steps) {
        const state = page.locator(`#step-${id} .state`);
        expect(await state.isVisible()).toBe(true);
        const said = await state.innerText();
        expect(said).toContain(`“${shows.requirement}”`);
        const spec = join(folder, 'openspec/specs', shows.capability, 'spec.md');
        const isBuilt =
          existsSync(spec) &&
          readFileSync(spec, 'utf8').includes(`### Requirement: ${shows.requirement}\n`);
        if (isBuilt) {
          expect(said).toContain('Built. The program can do this today.');
          expect(said).not.toContain('Planned');
        } else {
          expect(said).toContain('Planned. The program cannot do this yet.');
          expect(said).not.toContain('Built');
        }
        states.push(isBuilt ? 'built' : 'planned');
        // Numbers are examples, and say so where they are.
        const numbers = page.locator(`#step-${id} .picture`);
        expect(await numbers.locator('dd').count()).toBe(4);
        expect(await numbers.getByText(EXAMPLE, { exact: true }).isVisible()).toBe(true);
      }
      expect(states.slice(0, 3)).toEqual(['planned', 'built', 'built']);
      // A person reads at the top too that this is a plan.
      expect(await page.locator('main .notice').innerText()).toContain('Nothing is released yet.');
    });
  });

  it('shows what a counter was before it went up', async () => {
    await visit({}, async (page) => {
      await page.goto('/');
      const counter = (id: string, name: string) =>
        page.locator(`#step-${id} dl > div`, { hasText: name }).locator('dd').innerText();
      expect((await counter('build', 'Repairs')).trim()).toBe('0');
      expect((await counter('checks', 'Repairs')).replace(/\s+/g, ' ').trim()).toBe('1 was 0');
      expect((await counter('review', 'Problems found')).replace(/\s+/g, ' ').trim()).toBe(
        '1 was 0',
      );
    });
  });
});

describe('Visitors are not followed', () => {
  it('Watching the network', async () => {
    await visit({ viewport: size(1280) }, async (page, context) => {
      const asked: string[] = [];
      context.on('request', (request) => asked.push(request.url()));
      const failed: string[] = [];
      page.on('response', (response) => {
        if (!response.ok()) failed.push(response.url());
      });
      // Through all pages by their links, as a person goes.
      const seen = new Set<string>();
      const next = ['/'];
      for (let path = next.pop(); path !== undefined; path = next.pop()) {
        if (seen.has(path)) continue;
        seen.add(path);
        await page.goto(path);
        await fontsAreThere(page);
        const links = await page.evaluate<string[]>(
          `[...document.querySelectorAll('a[href]')].map(({ href }) => href)`,
        );
        next.push(
          ...links
            // The license of the font is a text and no page.
            .filter((link) => link.startsWith(site.address) && !link.endsWith('.txt'))
            .map((link) => new URL(link).pathname),
        );
        expect(
          await page.evaluate(
            `(async () => ({ here: localStorage.length, now: sessionStorage.length, bases: (await indexedDB.databases()).length, scripts: document.scripts.length, workers: (await navigator.serviceWorker.getRegistrations()).length }))()`,
          ),
        ).toEqual({ here: 0, now: 0, bases: 0, scripts: 0, workers: 0 });
        // Each page says what GitHub records.
        expect(await page.locator('footer').innerText()).toMatch(
          /GitHub records the internet address of each visitor/,
        );
      }
      expect([...seen].sort()).toEqual(pages.toSorted());
      expect(asked.length).toBeGreaterThan(pages.length);
      expect(asked.filter((url) => !url.startsWith(`${site.address}/`))).toEqual([]);
      expect(failed).toEqual([]);
      expect(await context.cookies()).toEqual([]);
    });
  });
});

describe('Everybody can use the website', () => {
  it('Without JavaScript', async () => {
    await visit({ ...PHONE, javaScriptEnabled: false }, async (page) => {
      await page.goto('/');
      const items = page.locator('ol.steps > li');
      expect(await items.count()).toBe(steps.length);
      for (const [index, item] of (await items.all()).entries()) {
        expect(await item.locator('h3').isVisible()).toBe(true);
        expect(await item.locator('svg.part').isVisible()).toBe(true);
        expect(await item.locator('.words').innerText()).toContain(steps[index]?.changed);
      }
      for (const path of pages.slice(2)) {
        await page.goto(path);
        const source = readFileSync(
          join(folder, (await page.locator('main').getAttribute('data-document')) ?? ''),
          'utf8',
        );
        const text = (await page.locator('.document').innerText()).replace(/\s+/g, ' ');
        for (const [, heading = ''] of source.matchAll(/^#+ (.+)$/gm))
          expect(text).toContain(heading);
        // The last cell of each row, so that no table is cut.
        for (const [, cell = ''] of source.matchAll(/\| ([^|`*[\]<>]+?) \|$/gm))
          expect(text).toContain(cell.replaceAll('\\', '').replace(/\s+/g, ' '));
      }
    });
  });

  it('works at every width, without scrolling sideways', async () => {
    await visit({}, async (page) => {
      for (const path of pages) {
        await page.goto(path);
        for (const width of [360, 414, 600, 671, 673, 800, 991, 993, 1280, 1920]) {
          await page.setViewportSize(size(width));
          expect(await sideways(page), `${path} at ${width}`).toBe(0);
          // One of both sections of each picture, and never none.
          if (path === '/')
            expect(await page.locator('.steps svg:visible').count(), String(width)).toBe(
              steps.length,
            );
        }
      }
    });
  });

  it('works with the keyboard alone', async () => {
    await visit({ viewport: size(1280) }, async (page) => {
      for (const path of pages) {
        await page.goto(path);
        const count = await page.locator('a[href]').count();
        const reached = new Set<string>();
        for (let press = 0; press < count; press++) {
          await page.keyboard.press('Tab');
          const at = await page.evaluate<{
            name: string;
            index: number;
            outline: string;
            top: number;
            high: number;
          }>(
            `(() => {
              const one = document.activeElement;
              const { outlineStyle, outlineWidth } = getComputedStyle(one);
              const { top, height } = one.getBoundingClientRect();
              return { name: one.textContent.trim(), index: [...document.querySelectorAll('a[href]')].indexOf(one), outline: outlineStyle + ' ' + outlineWidth, top, high: height };
            })()`,
          );
          expect(at.outline, `${path}: ${at.name}`).toBe('solid 3px');
          expect(at.top, `${path}: ${at.name} is on the screen`).toBeGreaterThanOrEqual(0);
          expect(at.high).toBeGreaterThan(0);
          reached.add(String(at.index));
        }
        expect(reached.size, path).toBe(count);
      }
      // The first link leads past the menu.
      await page.goto('/docs/');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
      expect(await page.evaluate('document.activeElement.id')).toBe('content');
      await page.keyboard.press('Tab');
      expect(await page.evaluate("document.activeElement.closest('main') !== null")).toBe(true);
    });
  });

  // Colors do not depend on the width, and names not on the colors. So each theme is seen at one of them.
  it.each([
    ['light', 360],
    ['dark', 1280],
  ] as const)('has enough contrast and names for everything, %s at %i', async (theme, width) => {
    await visit({ viewport: size(width), colorScheme: theme }, async (page) => {
      for (const path of pages) {
        await page.goto(path);
        expect(await page.evaluate('getComputedStyle(document.body).backgroundColor')).toBe(
          `rgb(${(look[theme].page.match(/[\da-f]{2}/g) ?? []).map((part) => parseInt(part, 16)).join(', ')})`,
        );
        await page.addScriptTag({ path: AXE });
        const { violations } = await page.evaluate<{
          violations: { id: string; help: string; nodes: { html: string }[] }[];
        }>(`axe.run(document, { resultTypes: ['violations'] })`);
        expect(
          violations.map(({ id, help, nodes }) => `${id}: ${help}: ${nodes[0]?.html ?? ''}`),
          path,
        ).toEqual([]);
      }
    });
  });

  it('has enough contrast in the pictures', () => {
    const light = (color: string) => {
      const [r = 0, g = 0, b = 0] = (color.match(/[\da-f]{2}/gi) ?? []).map((part) => {
        const value = parseInt(part, 16) / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (one: string, two: string) => {
      const [low = 0, high = 0] = [light(one), light(two)].sort((a, b) => a - b);
      return (high + 0.05) / (low + 0.05);
    };
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    for (const theme of [look.light, look.dark]) {
      expect(contrast(theme.label, theme.labelInk)).toBeGreaterThanOrEqual(7);
      expect(contrast(theme.yours[0], theme.outline)).toBeGreaterThanOrEqual(4.5);
      // Signs, and the outline or the color of the things on the floor.
      for (const sign of [theme.yes, theme.no])
        expect(contrast(sign, theme.mark)).toBeGreaterThanOrEqual(4.5);
      for (const material of [theme.yours, theme.builder, theme.reviewer, theme.paper, theme.brick])
        expect(
          Math.max(...[...material, theme.outline].map((tone) => contrast(tone, theme.mat[0]))),
        ).toBeGreaterThanOrEqual(3);
    }
  });
});
