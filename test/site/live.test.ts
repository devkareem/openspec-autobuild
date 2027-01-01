// Uses the finished website in a real browser, the way visitors do who want no movement. So all still pictures
// are there. What moves is tested in movement.test.ts.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AXE } from '../../site/checks/browser.ts';
import { drawStep } from '../../site/src/drawing/draw.ts';
import { objects } from '../../site/src/drawing/objects.ts';
import { look, paint } from '../../site/src/look.ts';
import { overview } from '../../site/src/scenes/main.ts';
import { scenes } from '../../site/src/scenes/short.ts';
import { EXAMPLE, labels, MADE_UP, words } from '../../site/src/scenes/words.ts';
import { put } from '../helpers.js';
import {
  fontsAreThere,
  openWebsite,
  PHONE,
  sideways,
  size,
  type Options,
  type Website,
} from './visitor.js';
import { website } from './website.js';

const steps = words.main.steps;
/** Every step of every scene, in the order of the page. */
const all = (['main', 'stuck', 'waiting', 'outside'] as const).flatMap((name) =>
  words[name].steps.map((told, index) => {
    const drawing = scenes[name].steps[index];
    if (!drawing) throw new Error(`The step "${told.id}" has no picture.`);
    return { ...told, scene: scenes[name], drawing };
  }),
);
let folder: string;
let site: Website | undefined;

/** The name of each page in the address, with the documents as they are now. */
let pages: string[];

beforeAll(async () => {
  folder = website();
  // Some steps that are built today are only planned in this copy, and the other way around. Every other
  // requirement that a scene shows is planned. So the test does not depend on what is built on the day when it runs.
  const onlyBuilt = (capability: string, ...built: string[]) => {
    const text = (names: string[]) =>
      names.map((name) => `### Requirement: ${name}\nIt SHALL work.\n`).join('');
    const shown = all.flatMap(({ shows }) => shows).filter((one) => one.capability === capability);
    const planned = new Set(shown.map(({ requirement }) => requirement));
    for (const name of built) expect(planned.delete(name), name).toBe(true);
    put(join(folder, 'openspec/specs', capability, 'spec.md'), text(built));
    put(
      join(folder, 'openspec/changes', `add-${capability}-later/specs`, capability, 'spec.md'),
      `## ADDED Requirements\n\n${text([...planned])}`,
    );
  };
  onlyBuilt('project-scan', 'Readiness is explained', 'A scan changes nothing');
  onlyBuilt(
    'questions-first',
    'All changes are read for questions',
    'Each question can be answered fast',
  );
  // The branch of a run is there first. Reviews and pictures, about which the same step tells, are not.
  onlyBuilt('safe-workspace', 'Results come back as a branch');
  for (const capability of ['review-loop', 'live-testing', 'progress-dashboard'])
    onlyBuilt(capability);
  pages = [
    '/',
    '/docs/',
    ...readdirSync(join(folder, 'docs'))
      .filter((name) => name.endsWith('.md'))
      .map((name) => `/docs/${name.slice(0, -3).toLowerCase()}/`),
  ];
  expect(pages.length).toBeGreaterThan(4);
  site = await openWebsite(folder);
});

// When the build failed, there is none, and only that failure matters.
afterAll(() => site?.close());

const visit: Website['visit'] = (options, look) => {
  if (!site) throw new Error('The website is not open.');
  return site.visit({ reducedMotion: 'reduce', ...options }, look);
};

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
      const shown = page.locator('.scene').first().locator('.steps > li');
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

/** What a picture shows, measured on the screen and not read in the data of the scene. */
interface Drawn {
  id: string;
  /** How large one unit of the scene is on the screen. */
  scale: number;
  things: {
    id: string;
    box: Rect;
    /** The signs in it, by their form. */
    has: string[];
    colors: string[];
    /** Whose drawing somebody sees in the middle of its sign. */
    onTop: string | null;
  }[];
  ways: { from: Point; to: Point; has: string[] }[];
  needs: { from: Point; to: Point }[];
}
interface Point {
  x: number;
  y: number;
}
const DRAWN = `[...document.querySelectorAll('.steps > li')].map((item) => {
  item.scrollIntoView({ block: 'center' });
  const picture = [...item.querySelectorAll('svg')].find((one) => one.getClientRects().length);
  const at = (one) => (({ left, top, right, bottom }) => ({ left, top, right, bottom }))(one.getBoundingClientRect());
  const middle = (one) => (({ left, top, right, bottom }) => ({ x: (left + right) / 2, y: (top + bottom) / 2 }))(at(one));
  const along = (line, share) => {
    const { x, y } = line.getPointAtLength(line.getTotalLength() * share).matrixTransform(line.getScreenCTM());
    return { x, y };
  };
  const signs = (one) => ['yes', 'no', 'stripe', 'glass'].filter((name) => one.querySelector('.' + name));
  return {
    id: item.id.replace('step-', ''),
    scale: picture.getBoundingClientRect().width / picture.viewBox.baseVal.width,
    things: [...picture.querySelectorAll('[data-id]')].map((one) => {
      const sign = one.querySelector('.yes, .no');
      const { x, y } = middle(sign ?? one);
      return {
        id: one.dataset.id,
        box: at(one),
        has: signs(one),
        colors: [...new Set([...one.querySelectorAll('path, circle, text')].map((part) => getComputedStyle(part).fill))],
        onTop: document.elementFromPoint(x, y)?.closest('[data-id]')?.dataset.id ?? null,
      };
    }),
    ways: [...picture.querySelectorAll('.way')].map((way) => ({
      from: along(way.querySelector('.strip'), 0),
      to: middle(way.querySelector('.head')),
      has: signs(way.nextElementSibling),
    })),
    needs: [...picture.querySelectorAll('.need')].map((line) => ({ from: along(line, 0), to: along(line, 1) })),
  };
})`;

const middleOf = ({ left, top, right, bottom }: Rect): Point => ({
  x: (left + right) / 2,
  y: (top + bottom) / 2,
});
/** How far a point is away from a thing. In it, that is nothing. */
const away = ({ x, y }: Point, { left, top, right, bottom }: Rect) =>
  Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom));

const rgb = (color: string) =>
  `rgb(${(color.match(/[\da-f]{2}/g) ?? []).map((part) => parseInt(part, 16)).join(', ')})`;

describe('The scene shows what the text says', () => {
  // Both sections of each picture, and both themes.
  const views: Options[] = [
    { viewport: size(1280), colorScheme: 'dark' },
    { ...PHONE, colorScheme: 'light' },
  ];
  /** The pictures of all steps, or of one with a way to its things. */
  const drawn = (options: Options) =>
    visit(options, async (page) => {
      await page.goto('/');
      await fontsAreThere(page);
      return page.evaluate<Drawn[]>(DRAWN);
    });
  const pick = (all: Drawn[], id: string) => {
    const picture = all.find((one) => one.id === id);
    if (!picture) throw new Error(`The step "${id}" has no picture.`);
    const thing = (name: string) => {
      const found = picture.things.find((one) => one.id === name);
      if (!found) throw new Error(`"${name}" is not in the picture of the step "${id}".`);
      return found;
    };
    return { ...picture, thing };
  };
  const counters = (id: string) =>
    visit({}, async (page) => {
      await page.goto('/');
      const all = await page.locator(`#step-${id} dl > div`).allInnerTexts();
      return all.map((one) => one.replace(/\s+/g, ' ').trim());
    });
  const labelsOf = (options: Options, id: string) =>
    visit(options, async (page) => {
      await page.goto('/');
      return page.locator(`#step-${id} svg:visible .label text`).allTextContents();
    });

  it('A failed check', async () => {
    for (const view of views) {
      const { thing, ways, scale } = pick(await drawn(view), 'checks');
      const [change, closed, open] = [thing('recipes'), thing('tests'), thing('types')];
      // The signs have other forms and not only other colors, and nothing covers them.
      expect(closed.has).toEqual(['no', 'stripe']);
      expect(open.has).toEqual(['yes']);
      expect([closed.onTop, open.onTop]).toEqual(['tests', 'types']);
      // The change has passed the open gate, and stands in front of the closed one.
      const place = [closed, change, open].map(({ box }) => middleOf(box).x);
      expect(place).toEqual(place.toSorted((one, two) => one - two));
      expect(change.box.bottom).toBeGreaterThan(closed.box.bottom);
      expect(change.box.bottom).toBeLessThan(open.box.bottom);
      // One arrow leads from it back to the session, with the sign on it.
      expect(ways).toHaveLength(1);
      for (const { from, to, has } of ways) {
        expect(away(from, change.box) / scale).toBeLessThan(40);
        expect(away(to, thing('builder').box) / scale).toBeLessThan(40);
        expect(has).toEqual(['no']);
      }
      expect(await labelsOf(view, 'checks')).toContain('Tests: failed');
    }
    expect(await counters('checks')).toContain('Repairs 1 was 0');
  });

  it('A review', async () => {
    for (const view of views) {
      const { things, thing, ways, scale } = pick(await drawn(view), 'review');
      const [reviewer, builder] = [thing('reviewer'), thing('builder')];
      // It is another one than the builder: it stands behind glass, and has other colors.
      expect(reviewer.has).toEqual(['glass']);
      expect(builder.has).toEqual([]);
      const { reviewer: own, builder: other } =
        look[view?.colorScheme === 'dark' ? 'dark' : 'light'];
      expect(reviewer.colors).toEqual(expect.arrayContaining(own.map(rgb)));
      expect(builder.colors).toEqual(expect.arrayContaining(other.map(rgb)));
      for (const color of other) expect(reviewer.colors).not.toContain(rgb(color));
      // The running project is next to it.
      expect(away(middleOf(reviewer.box), thing('running').box) / scale).toBeLessThan(90);
      // One arrow brings the problem to the builder.
      expect(ways).toHaveLength(1);
      for (const { from, to, has } of ways) {
        expect(away(from, reviewer.box) / scale).toBeLessThan(40);
        expect(away(to, builder.box) / scale).toBeLessThan(40);
        expect(has).toEqual(['no']);
      }
      // The files are behind the wall, which goes around them, and the reviewer is outside of it.
      const stones = things
        .filter(({ id }) => id.startsWith('wall-'))
        .map(({ box }) => middleOf(box));
      const around = ({ box }: { box: Rect }) => {
        const { x } = middleOf(box);
        const low = box.bottom;
        return [
          stones.some((one) => one.x < x - 20 * scale),
          stones.some((one) => one.x > x + 20 * scale),
          stones.some((one) => one.y < low - 40 * scale),
          stones.some((one) => one.y > low),
        ];
      };
      expect(around(thing('copy'))).toEqual([true, true, true, true]);
      expect(around(builder)).toEqual([true, true, true, true]);
      expect(around(reviewer)).not.toEqual([true, true, true, true]);
      expect(await labelsOf(view, 'review')).toContain('Reviewer: cannot edit');
    }
    expect(await counters('review')).toEqual([
      'Changes finished 0',
      'Reviews 1 was 0',
      'Problems found 1 was 0',
      'Repairs 2 was 1',
    ]);
  });

  it('every picture has the things, arrows and lines of its step, where they belong', async () => {
    for (const view of views)
      for (const [index, picture] of (await drawn(view)).entries()) {
        const step = all[index]?.drawing;
        if (!step) throw new Error('A picture has no step.');
        const { things, ways, needs, scale, thing } = pick([picture], step.id);
        expect(things.map(({ id }) => id).sort()).toEqual(step.things.map(({ id }) => id).sort());
        expect(ways).toHaveLength(step.ways?.length ?? 0);
        for (const [place, { from, to }] of (step.ways ?? []).entries()) {
          const way = ways[place];
          if (!way) throw new Error('A way has no arrow.');
          const end = thing(to).box;
          expect(away(way.to, end) / scale, `${step.id}: the tip is at ${to}`).toBeLessThan(40);
          if (typeof from !== 'string') continue;
          const start = thing(from).box;
          expect(away(way.from, start) / scale, `${step.id}: it begins at ${from}`).toBeLessThan(
            40,
          );
          expect(away(way.from, end)).toBeGreaterThan(away(way.to, end));
        }
        expect(needs).toHaveLength(step.needs?.length ?? 0);
        for (const [place, { from, to }] of (step.needs ?? []).entries()) {
          const line = needs[place];
          if (!line) throw new Error('A need has no line.');
          expect(away(line.from, thing(from).box) / scale, `${step.id}: ${from}`).toBeLessThan(10);
          expect(away(line.to, thing(to).box) / scale, `${step.id}: ${to}`).toBeLessThan(10);
        }
      }
  });

  it('what a step is about has color, and everything else is plain', async () => {
    for (const view of views) {
      const theme = look[view?.colorScheme === 'dark' ? 'dark' : 'light'];
      const plain = ['none', ...[...theme.plain, theme.plainOutline].map(rgb)];
      for (const [index, { id: step, things }] of (await drawn(view)).entries())
        for (const { id, colors } of things) {
          const own = colors.filter((color) => !plain.includes(color));
          if (all[index]?.drawing.focus.includes(id))
            expect(own.length, `${step}: ${id}`).toBeGreaterThan(0);
          else expect(own, `${step}: ${id}`).toEqual([]);
        }
    }
  });
});

describe('Each step has a still picture', () => {
  it('With a screen reader', async () => {
    for (const options of [{ viewport: size(1280) }, PHONE])
      await visit({ ...options, javaScriptEnabled: false }, async (page) => {
        await page.goto('/');
        for (const step of all) {
          const heard = await page.locator(`#step-${step.id}`).ariaSnapshot();
          const number = step.scene.steps.indexOf(step.drawing) + 1;
          const place = [`${number} ${step.title}`, step.text.join(' '), step.changed].map((text) =>
            heard.indexOf(text),
          );
          expect(place, heard).not.toContain(-1);
          expect(place).toEqual(place.toSorted((one, two) => one - two));
          // No picture and none of its parts: they would be a list of names without a story.
          expect(heard).not.toMatch(/- (?:img|graphics|image|figure|group)/);
          const spoken = [step.title, ...step.text, step.changed].join(' ');
          for (const { text } of drawStep(step.scene, step.drawing, 'whole').labels)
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
      expect(shown.map(({ id }) => id)).toEqual(all.map(({ id }) => `step-${id}`));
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

  it('also with larger letters', async () => {
    await visit(PHONE, async (page) => {
      await page.goto('/');
      for (const width of [360, 414])
        for (const percent of [100, 125, 150, 200]) {
          await page.setViewportSize(size(width));
          await page.addStyleTag({ content: `html { font-size: ${percent}% !important; }` });
          const name = `${width} px and ${percent} %`;
          expect(await sideways(page), name).toBe(0);
          // Each text has the room that it needs, so none is cut and none runs into the next one.
          expect(
            await page.evaluate<string[]>(
              `[...document.querySelectorAll('h1, h2, h3, h3 span, dt, dd, .state strong, .example, header a')]
                .filter((one) => one.scrollWidth > one.clientWidth + 1 && one.clientWidth > 0)
                .map((one) => one.textContent.trim())`,
            ),
            name,
          ).toEqual([]);
        }
    });
  });

  it('every thing is drawn inside of its own column, on which the order from back to front relies', async () => {
    // Each thing with every mark that it has in a scene.
    const drawings = new Map<string, string>();
    for (const { things } of [overview, ...all.map(({ drawing }) => drawing)])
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
      for (const { id, shows, numbers: counted } of all) {
        const state = page.locator(`#step-${id} .state`);
        expect(await state.isVisible()).toBe(true);
        const said = await state.innerText();
        for (const { requirement } of shows) expect(said).toContain(`“${requirement}”`);
        const isBuilt = shows.every(({ capability, requirement }) => {
          const spec = join(folder, 'openspec/specs', capability, 'spec.md');
          return (
            existsSync(spec) &&
            readFileSync(spec, 'utf8').includes(`### Requirement: ${requirement}\n`)
          );
        });
        if (isBuilt) {
          expect(said).toContain('Built. The program can do this today.');
          expect(said).not.toContain('Planned');
        } else {
          expect(said).toContain('Planned. The program cannot do this yet.');
          expect(said).not.toContain('Built');
        }
        states.push(isBuilt ? 'built' : 'planned');
        // Numbers and everything else in a picture are examples, and say so where they are.
        const picture = page.locator(`#step-${id} .picture`);
        expect(await picture.locator('dd').count()).toBe(counted ? 4 : 0);
        const example = picture.getByText(counted ? EXAMPLE : MADE_UP, { exact: true });
        expect(await example.isVisible()).toBe(true);
      }
      expect(states.slice(0, 3)).toEqual(['planned', 'built', 'built']);
      expect(states[steps.findIndex(({ id }) => id === 'finished')]).toBe('planned');
      expect(states[all.findIndex(({ id }) => id === 'shelf')]).toBe('planned');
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
    const address = site?.address ?? '';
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
            .filter((link) => link.startsWith(`${address}/`) && !link.endsWith('.txt'))
            .map((link) => new URL(link).pathname),
        );
        expect(
          await page.evaluate(
            `(async () => ({ here: localStorage.length, now: sessionStorage.length, bases: (await indexedDB.databases()).length, scripts: document.scripts.length, workers: (await navigator.serviceWorker.getRegistrations()).length }))()`,
          ),
        ).toEqual({ here: 0, now: 0, bases: 0, scripts: path === '/' ? 1 : 0, workers: 0 });
        // Each page says what GitHub records.
        expect(await page.locator('footer').innerText()).toMatch(
          /GitHub records the internet address of each visitor/,
        );
      }
      expect([...seen].sort()).toEqual(pages.toSorted());
      expect(asked.length).toBeGreaterThan(pages.length);
      expect(asked.filter((url) => !url.startsWith(`${address}/`))).toEqual([]);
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
      expect(await items.count()).toBe(all.length);
      // Buttons that do nothing would only confuse.
      expect(await page.locator('button:visible').count()).toBe(0);
      for (const [index, item] of (await items.all()).entries()) {
        expect(await item.locator('h3').isVisible()).toBe(true);
        expect(await item.locator('svg.part').isVisible()).toBe(true);
        expect(await item.locator('.words').innerText()).toContain(all[index]?.changed);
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
              all.length,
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
