// Uses the scenes that move, in a real browser: with the mouse, with a finger and with keys.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AXE, LONGEST, type Page } from '../../site/checks/browser.ts';
import { scenes } from '../../site/src/scenes/short.ts';
import { controls, labels, words } from '../../site/src/scenes/words.ts';
import { seen, stillsOf, watch, type Seen } from './moving.js';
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

const names = ['main', 'stuck', 'waiting', 'outside'] as const;
const DESK = { viewport: size(1280) };
let site: Website | undefined;
let stills: Record<string, string> = {};

beforeAll(async () => {
  site = await openWebsite(website());
  stills = await stillsOf(site);
});
afterAll(() => site?.close());

const open = <T>(options: Options, look: (page: Page) => Promise<T>) => {
  if (!site) throw new Error('The website is not open.');
  return watch(site, stills, options, look);
};

const sceneOf = (page: Page, index = 0) => page.locator('.scene').nth(index);
const button = (page: Page, name: string, scene = 0) =>
  sceneOf(page, scene).getByRole('button', { name, exact: true });
const numbered = (page: Page, step: number, scene = 0) =>
  sceneOf(page, scene).locator('.line button').nth(step);
/** The name of a step, by its place in its scene. */
const nameOf = (step: number, scene = 0) => words[names[scene] ?? 'main'].steps[step]?.id ?? '';

const near = (one: readonly number[], two: readonly number[]) =>
  one.every((value, index) => Math.abs(value - (two[index] ?? NaN)) < 0.6);
const placeIn = ({ things }: Seen, id: string) => {
  const found = things.find((one) => one.id === id);
  if (!found) throw new Error(`"${id}" is not in the picture.`);
  return found.at;
};

/** Something travels in the scene. How fast does not matter. */
async function goesOn(page: Page, test: typeof expect, scene = 0) {
  const { travelers } = await seen(page, scene);
  expect(travelers.length).toBeGreaterThan(0);
  await test
    .poll(async () => (await seen(page, scene)).travelers, { timeout: LONGEST })
    .not.toEqual(travelers);
}
/** Nothing in the scene moves, also a while later. */
async function standsStill(page: Page, scene = 0) {
  // A pause begins with the next picture of the browser.
  await page.evaluate(
    'Promise.all(document.getAnimations().map(({ ready }) => ready)).then(() => 0)',
  );
  const before = await seen(page, scene);
  await page.waitForTimeout(300);
  expect(await seen(page, scene)).toEqual(before);
}

describe('The visitor sets the pace', () => {
  it('Going back', async () => {
    await open(DESK, async (page) => {
      // How it was at the seventh step the first time.
      await numbered(page, 6).click();
      await page.evaluate('settle()');
      const first = await seen(page);
      expect(first).toMatchObject({ steps: ['checks'], marked: '7', isStill: true });
      expect(first.counters).toContain('Repairs 1 was 0');

      await button(page, 'Next').click();
      const eighth = await seen(page);
      expect(eighth).toMatchObject({ steps: ['review'], marked: '8' });
      expect(eighth.words).not.toBe(first.words);
      expect(eighth.counters).toContain('Repairs 2 was 1');

      await button(page, 'Back').click();
      await page.evaluate('settle()');
      const again = await seen(page);
      // The travelers go around all the time, and everything else is the same.
      expect({ ...again, travelers: [], isStill: true }).toEqual({ ...first, travelers: [] });
      expect(again.isStill).toBe(true);
    });
  });

  it('Pause', async ({ expect: test }) => {
    await open(DESK, async (page) => {
      await numbered(page, 7).click();
      await goesOn(page, test);
      await button(page, 'Pause').click();
      await standsStill(page);

      // The steps can still be changed, and each one stands still at once, as its picture.
      for (const [press, step] of [
        [() => button(page, 'Next').click(), 8],
        [() => button(page, 'Back').click(), 7],
        [() => numbered(page, 2).click(), 2],
      ] as const) {
        await press();
        expect(await seen(page)).toMatchObject({ steps: [nameOf(step)], isStill: true });
        await standsStill(page);
      }
      await button(page, 'Go on').click();
      expect(await button(page, 'Pause').isVisible()).toBe(true);
      await goesOn(page, test);
      expect((await seen(page)).steps).toEqual(['questions']);
    });
  });

  it('a pause in the middle of a movement holds it there, and it goes on from there', async ({
    expect: test,
  }) => {
    await open(DESK, async (page) => {
      await numbered(page, 4).click();
      const { middle, held } = await page.evaluate<{ middle: Seen; held: Seen }>(`(() => {
        press(0, 'next');
        // The time is set and goes on from there, until the pause.
        for (const one of document.getAnimations()) one.currentTime = 500;
        const middle = look(0);
        press(0, 'pause');
        return { middle, held: look(0) };
      })()`);
      expect(held).toEqual(middle);
      const [from, to] = [scenes.main.steps[4], scenes.main.steps[5]];
      expect([from?.id, to?.id]).toEqual(['copy', 'build']);
      await standsStill(page);
      const between = placeIn(await seen(page), 'recipes');
      expect(near(between, placeIn(middle, 'recipes'))).toBe(true);
      await button(page, 'Go on').click();
      await test.poll(async () => (await seen(page)).isStill, { timeout: LONGEST }).toBe(true);
      expect(near(between, placeIn(await seen(page), 'recipes'))).toBe(false);
    });
  });

  it('Scrolling past', async ({ expect: test }) => {
    const where = (page: Page) => page.evaluate<number>('scrollY');
    /**
     * Where the page stands, and if the scene is under the hand there. The browser glides on for a while after
     * somebody has let go, so both are only certain when it rests, and only when they are read together.
     */
    const atRest = (page: Page) =>
      page.evaluate<[at: number, isOver: boolean]>(`new Promise((done) => {
        let [last, same] = [NaN, 0];
        const look = () => {
          same = scrollY === last ? same + 1 : 0;
          last = scrollY;
          if (same < 10) requestAnimationFrame(look);
          else done([last, !!document.elementFromPoint(180, 200).closest('.scene, section')]);
        };
        look();
      })`);
    /** Goes from above the first scene to below it, always over the scene. */
    const over = async (page: Page, scroll: () => Promise<unknown>) => {
      await page.evaluate("sceneAt(0).scrollIntoView({ block: 'start' })");
      const end = await page.evaluate<number>(
        'scrollY + sceneAt(0).getBoundingClientRect().bottom',
      );
      const { steps } = await seen(page);
      for (;;) {
        const [at, isOver] = await atRest(page);
        if (at >= end - 200) break;
        expect(isOver).toBe(true);
        await scroll();
        await test.poll(() => where(page), { timeout: LONGEST }).toBeGreaterThan(at + 50);
      }
      expect((await seen(page)).steps).toEqual(steps);
    };
    await open(DESK, async (page) => {
      await numbered(page, 7).click();
      await page.mouse.move(180, 200);
      await over(page, () => page.mouse.wheel(0, 200));
    });
    await open(PHONE, async (page) => {
      const finger = await page.context().newCDPSession(page);
      const touch = (type: string, ...at: number[]) =>
        finger.send('Input.dispatchTouchEvent', {
          type: type as 'touchStart',
          touchPoints: at.map((y) => ({ x: 180, y })),
        });
      await numbered(page, 7).tap();
      await over(page, async () => {
        await touch('touchStart', 500);
        for (let y = 480; y >= 260; y -= 20) await touch('touchMove', y);
        await touch('touchEnd');
      });
    });
  });

  it('no step comes by itself', async () => {
    await open(DESK, async (page) => {
      await page.clock.install();
      await page.goto('/');
      for (const [scene] of names.entries()) {
        await button(page, 'Next', scene).click();
        await page.evaluate('settle()');
        await page.clock.runFor('01:00:00');
        // Also the travelers have gone their way many times.
        await page.evaluate('hold(600000)');
        expect((await seen(page, scene)).steps).toEqual([nameOf(1, scene)]);
      }
    });
  });
});

describe('Things move from one step to the next', () => {
  interface Travel {
    from: string;
    to: string;
    before: Seen;
    start: Seen;
    middle: Seen;
    end: Seen;
    long: number;
  }
  // Every way between two steps: forward, back, and all jumps.
  it.each(names.map((name, index) => [name, index] as const))(
    '%s: from the old place to the new one, and into the still picture',
    async (name, index) => {
      const { steps } = scenes[name];
      const travels = await open(DESK, (page) =>
        page.evaluate<Travel[]>(`(async () => {
          const all = [];
          const count = ${steps.length};
          for (let from = 0; from < count; from++)
            for (let to = 0; to < count; to++) {
              if (from === to) continue;
              press(${index}, String(from + 1));
              await settle();
              hold(0);
              const before = look(${index});
              press(${index}, String(to + 1));
              const long = longest();
              hold(0);
              const start = look(${index});
              hold(500);
              const middle = look(${index});
              await settle();
              all.push({ from: before.steps[0], to: start.steps[0], before, start, middle, end: look(${index}), long });
            }
          return all;
        })()`),
      );
      expect(travels).toHaveLength(steps.length * (steps.length - 1));
      let moved = 0;
      for (const { from, to, before, start, middle, end, long } of travels) {
        const way = `${from} to ${to}`;
        const drawing = steps.find(({ id }) => id === to);
        if (!drawing) throw new Error(`There is no step "${to}".`);
        expect(before.isStill, way).toBe(true);
        expect(end, way).toMatchObject({ steps: [to], isStill: true });
        expect(long, way).toBeLessThan(2000);
        expect(end.things.map(({ id }) => id).sort()).toEqual(
          drawing.things.map(({ id }) => id).sort(),
        );
        // The text is there at once, and not at the end.
        expect([start.words, start.counters], way).toEqual([end.words, end.counters]);
        const old = new Map(before.things.map((one) => [one.id, one.at]));
        const movers: string[] = [];
        for (const { id, at } of end.things) {
          const here = placeIn(start, id);
          const was = old.get(id);
          if (was) expect(near(here, was), `${way}: ${id} begins where it was`).toBe(true);
          if (near(here, at)) {
            expect(near(placeIn(middle, id), at), `${way}: ${id} stays`).toBe(true);
            continue;
          }
          movers.push(id);
          expect(near(placeIn(middle, id), here), `${way}: ${id} has left`).toBe(false);
          expect(near(placeIn(middle, id), at), `${way}: ${id} is not there yet`).toBe(false);
        }
        moved += movers.length;
        // What moves is in front of everything else.
        const last = middle.things.slice(middle.things.length - movers.length);
        expect(last.map(({ id }) => id).sort(), way).toEqual(movers.sort());
        // What is new appears, and what is gone goes away.
        for (const { id, opacity } of start.things)
          if (!old.has(id) && !movers.includes(id)) expect(opacity, `${way}: ${id}`).toBe(0);
        for (const { id, opacity } of middle.things)
          if (!end.things.some((one) => one.id === id)) expect(opacity, `${way}: ${id}`).toBe(0);
      }
      // In the scene about waiting, everything stays where it is.
      if (name === 'waiting') expect(moved).toBe(0);
      else expect(moved).toBeGreaterThan(0);
    },
  );

  it('questions fly out of the changes, and the copy out of the project', async () => {
    await open(DESK, async (page) => {
      for (const [step, ids, source] of [
        [2, ['question-1', 'question-2', 'question-3'], 'groceries'],
        [2, ['answer'], 'person'],
        [4, ['copy'], 'project'],
      ] as const) {
        await numbered(page, step - 1).click();
        const start = await page.evaluate<Seen>(`press(0, 'next'), hold(0), look(0)`);
        for (const id of ids) expect(placeIn(start, id), id).toEqual(placeIn(start, source));
      }
    });
  });

  it('a traveler goes from one end of its arrow to the other, again and again', async () => {
    await open(DESK, async (page) => {
      for (const [scene, name] of names.entries())
        for (const [step, drawing] of scenes[name].steps.entries()) {
          await numbered(page, step, scene).click();
          const { rounds, ends } = await page.evaluate<{
            rounds: Seen[];
            ends: { from: number[]; to: number[] }[];
          }>(`(async () => {
            await settle();
            const at = (time) => (hold(time), look(${scene}));
            const rounds = Array.from({ length: 41 }, (_, part) => at(1500 + part * 130));
            const item = pictureOf(sceneAt(${scene}).querySelector('.steps > .now'));
            const point = (line, length) => (({ x, y }) => [x, y])(line.getPointAtLength(length));
            const ends = [...item.querySelectorAll('.way .strip:first-child')].map((line) => ({
              from: point(line, 0), to: point(line, line.getTotalLength()) }));
            return { rounds, ends };
          })()`);
          const ways = drawing.ways ?? [];
          expect(ends, drawing.id).toHaveLength(ways.length);
          for (const [index, { from, to }] of ends.entries()) {
            const places = rounds.map(({ travelers }) => travelers[index]?.at ?? [NaN, NaN]);
            const share = (place: readonly number[]) => {
              const long = Math.hypot(...[0, 1].map((one) => (to[one] ?? 0) - (from[one] ?? 0)));
              const away = Math.hypot(...[0, 1].map((one) => (place[one] ?? 0) - (from[one] ?? 0)));
              return away / long;
            };
            const shares = places.map(share);
            expect(Math.min(...shares), drawing.id).toBeLessThan(0.1);
            expect(Math.max(...shares), drawing.id).toBeGreaterThan(0.9);
            // It comes a second time, and never flies back: it is not seen when it begins again.
            const again = shares.findIndex(
              (one, at) => at > 0 && one < (shares[at - 1] ?? 0) - 0.3,
            );
            expect(again, drawing.id).toBeGreaterThan(0);
            for (const side of [again - 1, again])
              expect(rounds[side]?.travelers[index]?.opacity, drawing.id).toBeLessThan(0.6);
          }
        }
    });
  });

  it('a fast double click goes two steps, and ends in the still picture', async () => {
    await open(DESK, async (page) => {
      await button(page, 'Next').dblclick();
      expect((await seen(page)).steps).toEqual([nameOf(2)]);
      await button(page, 'Next').click({ clickCount: 3 });
      expect((await seen(page)).steps).toEqual([nameOf(5)]);
      await page.evaluate('settle()');
      expect(await seen(page)).toMatchObject({ steps: [nameOf(5)], isStill: true });
      // On the number of a step it is one choice, and the movement goes on.
      await page.evaluate('begun.length = 0');
      await numbered(page, 8).dblclick();
      expect(await page.evaluate('begun.filter((one) => one === "recipes").length')).toBe(2);
      expect((await seen(page)).steps).toEqual([nameOf(8)]);
    });
  });

  it('goes on when the size of the window changes in the middle', async () => {
    await open(DESK, async (page) => {
      await numbered(page, 4).click();
      const wide = await page.evaluate<Seen>(`press(0, 'next'), hold(500), look(0)`);
      expect(wide.isStill).toBe(false);
      for (const width of [700, 360]) {
        await page.setViewportSize(size(width));
        const now = await seen(page);
        expect(now.steps).toEqual(['build']);
        expect(near(placeIn(now, 'recipes'), placeIn(wide, 'recipes')), String(width)).toBe(true);
        expect(await sideways(page)).toBe(0);
      }
      await page.evaluate('settle()');
      expect(await seen(page)).toMatchObject({ steps: ['build'], isStill: true });
      await page.setViewportSize(size(1280));
      expect(await seen(page)).toMatchObject({ steps: ['build'], isStill: true });
    });
  });
});

describe('The buttons and keys of a scene', () => {
  type Press = (page: Page, name: string | number, scene: number) => Promise<void>;
  const find = (page: Page, name: string | number, scene: number) =>
    typeof name === 'number' ? numbered(page, name, scene) : button(page, name, scene);
  const ways: [string, Options, Press][] = [
    ['the mouse', DESK, (page, name, scene) => find(page, name, scene).click()],
    ['a finger', PHONE, (page, name, scene) => find(page, name, scene).tap()],
    [
      'Enter',
      DESK,
      async (page, name, scene) => {
        await find(page, name, scene).focus();
        await page.keyboard.press('Enter');
      },
    ],
    [
      'keys, after a click into the picture',
      DESK,
      async (page, name, scene) => {
        const key = {
          Back: 'ArrowLeft',
          Next: 'ArrowRight',
          Replay: 'r',
          Pause: 'p',
          'Go on': 'P',
        }[name];
        if (key === undefined) return find(page, name, scene).click();
        await sceneOf(page, scene).locator('.now .picture').click();
        await page.keyboard.press(key);
      },
    ],
  ];

  it.each(ways)('work with %s', async (_, options, press) => {
    // With an expect of its own for each round, because "poll" needs one that knows its test.
    await open(options, async (page) => {
      for (const [scene, name] of names.entries()) {
        const step = async () => (await seen(page, scene)).steps;
        const last = scenes[name].steps.length - 1;
        expect(await step()).toEqual([nameOf(0, scene)]);
        await press(page, 'Next', scene);
        expect(await step()).toEqual([nameOf(1, scene)]);
        await press(page, 'Next', scene);
        await press(page, 'Back', scene);
        expect(await step()).toEqual([nameOf(1, scene)]);
        await press(page, last, scene);
        expect(await seen(page, scene)).toMatchObject({
          steps: [nameOf(last, scene)],
          marked: String(last + 1),
        });
        // Replay shows the way to this step once more.
        await page.evaluate('settle().then(() => { begun.length = 0; })');
        await press(page, 'Replay', scene);
        expect(await page.evaluate<number>('begun.length'), name).toBeGreaterThan(0);
        expect(await step()).toEqual([nameOf(last, scene)]);
        await press(page, 'Pause', scene);
        await standsStill(page, scene);
        // Whoever wants to see it again wants to see it move.
        await press(page, 'Replay', scene);
        expect(await button(page, 'Pause', scene).isVisible()).toBe(true);
        await press(page, 'Pause', scene);
        await press(page, 'Go on', scene);
        expect(await button(page, 'Pause', scene).isVisible()).toBe(true);
        expect(await step()).toEqual([nameOf(last, scene)]);
      }
    });
  });

  it('do nothing beyond the first and the last step, and keep their place', async () => {
    await open(DESK, async (page) => {
      for (const [name, step] of [
        ['Back', 0],
        ['Next', 9],
      ] as const) {
        await numbered(page, step).click();
        const one = button(page, name);
        expect(await one.getAttribute('aria-disabled')).toBe('true');
        await one.focus();
        await page.keyboard.press('Enter');
        await page.keyboard.press(name === 'Back' ? 'ArrowLeft' : 'ArrowRight');
        expect((await seen(page)).steps).toEqual([nameOf(step)]);
        expect(await page.evaluate('document.activeElement.dataset.do')).toBe(name.toLowerCase());
      }
      await numbered(page, 4).click();
      for (const name of ['Back', 'Next'])
        expect(await button(page, name).getAttribute('aria-disabled')).toBe('false');
    });
  });

  it('leave the other keys to the browser, and keys outside of a scene too', async () => {
    await open(DESK, async (page) => {
      await numbered(page, 3).click();
      const said = await page.evaluate<Record<string, boolean>>(`(() => {
        const keys = { back: ['ArrowLeft', 'altKey'], reload: ['r', 'ctrlKey'], print: ['p', 'metaKey'],
          select: ['ArrowRight', 'shiftKey'], down: ['ArrowDown'], page: [' '], end: ['End'] };
        return Object.fromEntries(Object.entries(keys).map(([name, [key, more]]) => [name,
          document.activeElement.dispatchEvent(new KeyboardEvent('keydown',
            { key, bubbles: true, cancelable: true, ...(more ? { [more]: true } : {}) }))]));
      })()`);
      expect(Object.values(said)).toEqual(Object.values(said).map(() => true));
      expect((await seen(page)).steps).toEqual([nameOf(3)]);
      await page.locator('h1').click();
      for (const key of ['ArrowRight', 'ArrowLeft', 'r', 'p']) await page.keyboard.press(key);
      expect((await seen(page)).steps).toEqual([nameOf(3)]);
      expect(await button(page, 'Pause').isVisible()).toBe(true);
      // Each scene is for itself.
      await button(page, 'Next', 2).click();
      expect((await seen(page)).steps).toEqual([nameOf(3)]);
    });
  });

  it('can all be reached with Tab, and show where one is', async () => {
    await open(DESK, async (page) => {
      const count = await page.locator('button, main a[href]').count();
      await page.locator('#content').focus();
      const reached: string[] = [];
      for (let press = 0; press < count; press++) {
        await page.keyboard.press('Tab');
        const { name, outline } = await page.evaluate<{ name: string; outline: string }>(`(() => {
          const one = document.activeElement;
          const { outlineStyle, outlineWidth } = getComputedStyle(one);
          return { name: one.textContent.trim(), outline: outlineStyle + ' ' + outlineWidth };
        })()`);
        expect(outline, name).toBe('solid 3px');
        reached.push(name);
      }
      for (const { back, next, replay, pause } of [controls])
        expect(reached.join(' ')).toContain(`← ${back} ${next} → ${replay} ${pause} 1 2 3 4`);
      expect(reached.filter((name) => name === controls.replay)).toHaveLength(names.length);
    });
  });

  it.each([
    [360, 100],
    [360, 200],
    [414, 125],
    [800, 100],
    [1280, 100],
  ])('are large enough and stay in their place at %i px and %i percent', async (width, percent) => {
    await open({ viewport: size(width) }, async (page) => {
      await page.addStyleTag({ content: `html { font-size: ${percent}% !important; }` });
      await fontsAreThere(page);
      const boxes = () =>
        page.evaluate<{ name: string; x: number; y: number; w: number; h: number; cut: boolean }[]>(
          `[...document.querySelectorAll('.controls button')].map((one) => {
            const { x, y, width: w, height: h } = one.getBoundingClientRect();
            return { name: one.textContent.trim(), x, y: y + scrollY, w, h, cut: one.scrollWidth > one.clientWidth + 1 };
          })`,
        );
      const first = await boxes();
      for (const { name, w, h, cut } of first) {
        expect(Math.min(w, h), name).toBeGreaterThanOrEqual(24);
        expect(cut, name).toBe(false);
      }
      for (const [index, one] of first.entries())
        for (const two of first.slice(index + 1))
          expect(
            one.x < two.x + two.w &&
              two.x < one.x + one.w &&
              one.y < two.y + two.h &&
              two.y < one.y + one.h,
            `${one.name} and ${two.name}`,
          ).toBe(false);
      // Ten steps next to each other, also on a phone.
      if (percent === 100) expect(new Set(first.slice(4, 14).map(({ y }) => y)).size).toBe(1);
      expect(await sideways(page)).toBe(0);
      // Somebody who clicks "next" again and again never has to look for the button.
      const high = await page.evaluate('document.documentElement.scrollHeight');
      for (const [scene, name] of names.entries())
        for (let step = 1; step < scenes[name].steps.length; step++) {
          await page.evaluate(`press(${scene}, 'next')`);
          expect(await boxes(), `${name} ${step}`).toEqual(first);
          expect(await page.evaluate('document.documentElement.scrollHeight')).toBe(high);
          expect(await sideways(page)).toBe(0);
        }
    });
  });
});

describe('Trouble and safety are shown too', () => {
  const views: Options[] = [DESK, PHONE];
  /** Goes to a scene by its link, as a visitor does, and through all its steps. */
  const through = (options: Options, title: string, scene: number) =>
    open(options, async (page) => {
      await page.getByRole('link', { name: title }).click();
      expect(await page.evaluate('scrollY')).toBeGreaterThan(0);
      expect(await page.getByRole('heading', { name: title }).isVisible()).toBe(true);
      const all: Record<string, Seen & { start: Seen; signs: Record<string, string> }> = {};
      const { steps } = scenes[names[scene] ?? 'main'];
      for (const [index, { id }] of steps.entries()) {
        const start = await page.evaluate<Seen>(
          `(${index} && press(${scene}, 'next'), hold(0), look(${scene}))`,
        );
        await page.evaluate('settle()');
        const signs = await page.evaluate<Record<string, string>>(
          `Object.fromEntries([...pictureOf(sceneAt(${scene}).querySelector('.now')).querySelectorAll('[data-id]')]
            .map((one) => [one.dataset.id, one.querySelector('.no') ? 'no' : one.querySelector('.yes') ? 'yes' : '']))`,
        );
        all[id] = { ...(await seen(page, scene)), start, signs };
      }
      return (id: string) => {
        const step = all[id];
        if (!step) throw new Error(`There is no step "${id}".`);
        return step;
      };
    });
  const waysOf = (scene: 'stuck' | 'outside' | 'waiting', step: string) =>
    (scenes[scene].steps.find(({ id }) => id === step)?.ways ?? []).map(({ from, to, carries }) => [
      from,
      to,
      carries,
    ]);

  it('A stuck change', async () => {
    for (const view of views) {
      const step = await through(view, 'When a change gets stuck', 1);
      expect(step('stuck').signs.photos).toBe('no');
      expect(step('stuck').labels).toContain(labels.stuck);

      // The work is kept: the change goes from the copy onto the shelf, and stands on it.
      const shelf = step('shelf');
      expect(near(placeIn(shelf.start, 'photos'), placeIn(step('stuck'), 'photos'))).toBe(true);
      const [x, y] = placeIn(shelf, 'shelf');
      const [ownX, ownY] = placeIn(shelf, 'photos');
      expect(ownX).toBeCloseTo(x, 0);
      expect(ownY).toBeLessThan(y - 20);
      expect(shelf.labels).toContain('add-photos: kept');
      expect(shelf.words).toMatch(/Everything that was built .* goes onto a shelf/);

      // Others go on: the next change goes to the session, and the one that needs the stuck one waits.
      const others = step('others');
      expect(placeIn(others.start, 'search')).not.toEqual(placeIn(others, 'search'));
      expect(near(placeIn(others, 'search'), placeIn(step('stuck'), 'photos'))).toBe(true);
      expect(near(placeIn(others, 'photos'), placeIn(shelf, 'photos'))).toBe(true);
      expect(others.labels).toEqual(expect.arrayContaining(['add-search', 'add-sharing: waits']));
      expect(others.words).toContain('Every change that does not need the stuck one is built.');

      // A new session takes the work from the shelf.
      const again = step('again');
      expect(again.things.map(({ id }) => id)).not.toContain('builder');
      expect(step('stuck').things.map(({ id }) => id)).not.toContain('second');
      expect(again.labels).toContain('A new session');
      expect(near(placeIn(again.start, 'photos'), placeIn(shelf, 'photos'))).toBe(true);
      expect(near(placeIn(again, 'photos'), placeIn(step('stuck'), 'photos'))).toBe(true);
      expect(again.words).toMatch(/takes the work from the shelf/);
    }
  });

  it('Outside of the wall', async () => {
    for (const view of views) {
      const step = await through(view, 'What stays outside', 3);
      // The push ends at the wall, which has no way out, and the internet is behind it.
      const push = step('push');
      expect(waysOf('outside', 'push')).toEqual([['builder', 'wall-9-1', 'change']]);
      expect(push.travelers).toHaveLength(1);
      expect(push.signs['wall-9-1']).toBe('no');
      expect(push.things.filter(({ id }) => id.startsWith('wall-'))).toHaveLength(12);
      expect(placeIn(push, 'internet')[0]).toBeGreaterThan(placeIn(push, 'wall-9-1')[0] + 40);
      expect(push.labels).toEqual(
        expect.arrayContaining(['No address to push to', 'The internet']),
      );
      expect(push.words).toContain('That fails, because the copy has no address to push to.');

      // A program of another project goes down: the run stands still, and the person is told.
      const down = step('down');
      expect(push.signs['other-1']).toBe('yes');
      expect(down.signs['other-1']).toBe('no');
      expect([down.signs['other-0'], down.signs['other-2']]).toEqual(['yes', 'yes']);
      expect(waysOf('outside', 'down')).toEqual([['other-1', 'person', 'problem']]);
      expect(down.travelers).toHaveLength(1);
      expect(down.labels.sort()).toEqual(['It stopped', 'The run is paused', 'You are told']);
      expect(down.words).toContain('One of them stops, so the run pauses.');
      expect(down.words).toContain('You read which one it was');
    }
  });

  it('a wait at a usage limit: nothing moves but the clock, and the same session goes on', async () => {
    for (const view of views) {
      const step = await through(view, 'When the agent has to wait', 2);
      expect(step('limit').labels).toContain('Session: limit reached');
      expect(step('clock').labels).toContain('Dashboard: the run waits');
      for (const id of ['limit', 'clock', 'on'])
        expect(near(placeIn(step(id), 'builder'), placeIn(step('limit'), 'builder'))).toBe(true);
      expect(waysOf('waiting', 'on')).toEqual([['clock', 'builder', 'start']]);
      expect(step('on').labels).toContain('The same session');
      // The wait is over, so the clock stands too.
      expect([step('clock').hands.length, step('on').hands.length]).toEqual([1, 0]);
    }
    await open(DESK, async (page) => {
      await numbered(page, 1, 2).click();
      const [early, late] = await page.evaluate<[Seen, Seen]>(
        `settle().then(() => [1000, 3000].map((time) => (hold(time), look(2))))`,
      );
      expect(late.hands).not.toEqual(early.hands);
      expect({ ...late, hands: [] }).toEqual({ ...early, hands: [] });
      expect(await page.evaluate('begun.filter((one) => one === "hand").length')).toBeGreaterThan(
        0,
      );
      // It stands in the steps where the clock is not what they are about.
      await numbered(page, 0, 2).click();
      expect(
        (await page.evaluate<Seen>(`settle().then(() => (hold(3000), look(2)))`)).hands,
      ).toEqual([0]);
    });
  });
});

describe('Nobody needs the movement', () => {
  /** All steps are there as still pictures, with their texts and without buttons. */
  const isList = async (page: Page) => {
    const all = names.flatMap((name) => words[name].steps);
    const list = await page.evaluate<Seen[]>(
      `[...document.querySelectorAll('.scene')].flatMap((scene, index) =>
        [...scene.querySelectorAll('.steps > li')].map((item) => look(index, item)))`,
    );
    expect(list).toHaveLength(all.length);
    for (const [index, { isStill, steps, words: told, travelers }] of list.entries()) {
      const step = all[index];
      expect(isStill, step?.id).toBe(true);
      expect(steps).toContain(step?.id);
      expect(told).toContain(step?.changed);
      // Each traveler stands in the middle of its arrow, where the still picture has it.
      for (const { opacity } of travelers) expect(opacity).toBe(1);
    }
    expect(await page.locator('button:visible').count()).toBe(0);
    expect(await page.evaluate('document.getAnimations().length')).toBe(0);
    const places = await page.evaluate<number[]>(
      `[...document.querySelectorAll('.steps > li')].map((one) => one.getBoundingClientRect().top)`,
    );
    expect(places).toEqual([...new Set(places)].sort((one, two) => one - two));
  };

  it('Reduced movement', async () => {
    for (const options of [DESK, PHONE])
      await open({ ...options, reducedMotion: 'reduce' }, async (page) => {
        await isList(page);
        // Neither a click into a scene nor its keys start something.
        await page.locator('#step-review .picture').click();
        for (const key of ['ArrowRight', 'r', 'p', 'ArrowLeft']) await page.keyboard.press(key);
        await isList(page);
        expect(await page.evaluate('begun')).toEqual([]);
      });
  });

  it('follows the setting when it changes while the page is open', async ({ expect: test }) => {
    await open(DESK, async (page) => {
      const wantLess = async () => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        // The scene hears of it in the next moment.
        await test
          .poll(() => page.evaluate('document.getAnimations().length'), { timeout: LONGEST })
          .toBe(0);
        await isList(page);
      };
      await numbered(page, 4).click();
      await page.evaluate(`press(0, 'next'), hold(500)`);
      expect((await seen(page)).isStill).toBe(false);
      await wantLess();
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await goesOn(page, test);
      expect(await seen(page)).toMatchObject({ steps: ['build'], marked: '6' });
      await button(page, 'Next').click();
      expect((await seen(page)).steps).toEqual(['checks']);
      // A pause stays a pause.
      await button(page, 'Pause').click();
      await wantLess();
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      expect(await button(page, 'Go on').isVisible()).toBe(true);
      await standsStill(page);
      expect((await seen(page)).isStill).toBe(true);
    });
  });

  it('a screen reader has the whole list, also while a scene moves, and hears the chosen step', async () => {
    const plain = await site?.visit({ ...DESK, javaScriptEnabled: false }, async (page) => {
      await page.goto('/');
      return Promise.all(
        names.map((_, scene) => sceneOf(page, scene).locator('.steps').ariaSnapshot()),
      );
    });
    await open(DESK, async (page) => {
      for (const [scene, name] of names.entries()) {
        const step = words[name].steps[2];
        if (!step) throw new Error('A scene has at least three steps.');
        await numbered(page, 2, scene).click();
        expect(await sceneOf(page, scene).locator('.steps').ariaSnapshot()).toBe(plain?.[scene]);
        const said = sceneOf(page, scene).getByRole('status');
        expect(await said.textContent()).toBe(
          `Step 3: ${step.title}. ${step.text.join(' ')} What changed: ${step.changed}`,
        );
        expect(await numbered(page, 2, scene).getAttribute('aria-current')).toBe('step');
        expect(await sceneOf(page, scene).locator('[aria-current]').count()).toBe(1);
      }
      // The buttons say what they belong to.
      expect(await page.getByRole('group', { name: words.stuck.title }).count()).toBe(1);
    });
  });

  it('a scene that is printed is the list too', async () => {
    await open(DESK, async (page) => {
      await numbered(page, 2).click();
      await page.evaluate(`settle().then(() => press(0, 'pause'))`);
      await page.emulateMedia({ media: 'print' });
      expect(await page.locator('.controls:visible').count()).toBe(0);
      const tops = await page.evaluate<number[]>(
        `[...document.querySelectorAll('.steps > li')].map((one) => one.getBoundingClientRect().top)`,
      );
      expect(new Set(tops).size).toBe(tops.length);
    });
  });
});

describe('Everybody can use a scene that moves', () => {
  it.each([
    ['light', 360],
    ['dark', 1280],
  ] as const)('has enough contrast and names for everything, %s at %i', async (theme, width) => {
    await open({ viewport: size(width), colorScheme: theme }, async (page) => {
      await page.addScriptTag({ path: AXE });
      // The first step, one in the middle, and the last one, of all scenes at the same time.
      for (const pick of ['0', 'Math.floor(count / 2)', 'count - 1']) {
        await page.evaluate(`(async () => {
          for (const scene of document.querySelectorAll('.scene')) {
            const choices = scene.querySelectorAll('.line button');
            const count = choices.length;
            choices[${pick}].click();
          }
          await settle();
        })()`);
        const { violations } = await page.evaluate<{
          violations: { id: string; help: string; nodes: { html: string }[] }[];
        }>(`axe.run(document, { resultTypes: ['violations'] })`);
        expect(
          violations.map(({ id, help, nodes }) => `${id}: ${help}: ${nodes[0]?.html ?? ''}`),
          pick,
        ).toEqual([]);
      }
    });
  });

  it('asks no server for anything while it moves', async () => {
    if (!site) throw new Error('The website is not open.');
    const { address } = site;
    await site.visit({ ...DESK, reducedMotion: 'no-preference' }, async (page, context) => {
      const asked: string[] = [];
      context.on('request', (request) => asked.push(request.url()));
      const failed: string[] = [];
      page.on('pageerror', (error) => failed.push(String(error)));
      page.on('console', (message) => {
        if (message.type() !== 'log') failed.push(message.text());
      });
      await page.goto('/', { waitUntil: 'networkidle' });
      await fontsAreThere(page);
      expect(asked.length).toBeGreaterThan(1);
      expect(asked.filter((url) => !url.startsWith(`${address}/`))).toEqual([]);
      const loaded = asked.length;
      for (const [scene, name] of names.entries()) {
        for (let step = 1; step < scenes[name].steps.length; step++)
          await button(page, 'Next', scene).click();
        for (const press of ['Replay', 'Pause', 'Go on', 'Back'])
          await button(page, press, scene).click();
      }
      await page.waitForLoadState('networkidle');
      expect(asked.slice(loaded)).toEqual([]);
      expect(failed).toEqual([]);
      expect(await context.cookies()).toEqual([]);
      expect(await page.evaluate('localStorage.length + sessionStorage.length')).toBe(0);
    });
  });
});
