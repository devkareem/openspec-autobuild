// What the tests need inside of a page to look at a scene that moves. Time does not pass by itself there:
// a test sets it, so nothing depends on how fast the computer is.
import type { Page } from '../../site/checks/browser.ts';
import { size, type Options, type Website } from './visitor.js';

/** What a visitor sees of a scene. Places are in units of the scene, and so the same at every size. */
export interface Seen {
  /** The steps that are shown, by their names. */
  steps: string[];
  /** The step that is marked in the line of all steps. */
  marked: string;
  words: string;
  counters: string;
  /** From back to front. */
  things: { id: string; at: [number, number]; opacity: number }[];
  travelers: { at: [number, number]; opacity: number }[];
  /** How far the hand of the clock has turned, in degrees. */
  hands: number[];
  labels: string[];
  /** If the picture is what the page has without JavaScript, to the last sign. */
  isStill: boolean;
}

const TOOLS = `
  // The names of everything that began to move, and the movements.
  window.begun = [];
  const all = [];
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (...how) {
    window.begun.push(this.dataset.id ?? this.getAttribute('class'));
    const one = animate.apply(this, how);
    all.push(one);
    return one;
  };
  window.sceneAt = (index) => document.querySelectorAll('.scene')[index];
  window.pictureOf = (item) => [...item.querySelectorAll('svg')].find((one) => one.getClientRects().length);
  window.look = (index, item) => {
    const scene = window.sceneAt(index);
    const shown = [...scene.querySelectorAll('.steps > li')].filter(
      (one) => getComputedStyle(one).clipPath === 'none',
    );
    item ??= shown[0];
    const picture = window.pictureOf(item);
    const screen = picture.getScreenCTM().inverse();
    const state = (one) => {
      const { e, f } = screen.multiply(one.getScreenCTM());
      return { at: [e, f], opacity: Number(getComputedStyle(one).opacity) };
    };
    const section = picture.getAttribute('class');
    return {
      steps: shown.map(({ id }) => id.slice(5)),
      marked: scene.querySelector('[aria-current]')?.textContent.trim() ?? '',
      words: item.querySelector('.words').innerText,
      counters: item.querySelector('dl')?.innerText.replace(/\\s+/g, ' ') ?? '',
      things: [...picture.querySelectorAll('[data-id]')].map((one) => ({ id: one.dataset.id, ...state(one) })),
      travelers: [...picture.querySelectorAll('.traveler')].map(state),
      hands: [...picture.querySelectorAll('.hand')].map((one) => {
        const { a, b } = new DOMMatrix(getComputedStyle(one).transform);
        return Math.round((Math.atan2(b, a) * 180) / Math.PI);
      }),
      labels: [...picture.querySelectorAll('.label text')].map((one) => one.textContent),
      isStill: window.stills?.[item.id + ' ' + section] === picture.outerHTML,
    };
  };
  const moving = () => all.filter(({ playState }) => playState === 'running' || playState === 'paused');
  const ends = (one) => one.effect.getComputedTiming().endTime;
  /** Stops the time, and sets it for everything that moves. What is over by then has ended. */
  window.hold = (time) => {
    for (const one of moving())
      if (time >= ends(one)) one.finish();
      else {
        one.pause();
        one.currentTime = time;
      }
  };
  /** How long the movement takes that ends by itself. */
  window.longest = () => Math.max(0, ...moving().map(ends).filter(Number.isFinite));
  /** Ends the movement that ends by itself, and waits until the scene has noticed it. */
  window.settle = async () => {
    for (const one of moving()) if (Number.isFinite(ends(one))) one.finish();
    await new Promise((done) => setTimeout(done));
  };
  window.press = (index, name) => {
    const buttons = [...window.sceneAt(index).querySelectorAll('.controls button')];
    buttons.find((one) => one.dataset.do === name || one.textContent.trim() === name).click();
  };
`;

/** The pictures of all steps in both sections, on the page as it comes without JavaScript. */
export const stillsOf = (site: Website) =>
  site.visit({ viewport: size(1280), javaScriptEnabled: false }, async (page) => {
    await page.goto('/');
    return page.evaluate<Record<string, string>>(
      `Object.fromEntries([...document.querySelectorAll('.steps > li')].flatMap((item) =>
        [...item.querySelectorAll('svg')].map((one) => [item.id + ' ' + one.getAttribute('class'), one.outerHTML])))`,
    );
  });

/** Opens the page with the scenes, for somebody who has nothing against movement. */
export const watch = <T>(
  site: Website,
  stills: Record<string, string>,
  options: Options,
  look: (page: Page) => Promise<T>,
) =>
  site.visit({ reducedMotion: 'no-preference', ...options }, async (page) => {
    await page.addInitScript(TOOLS);
    await page.goto('/');
    await page.evaluate(`window.stills = ${JSON.stringify(stills)}; undefined`);
    return look(page);
  });

export const seen = (page: Page, scene = 0) => page.evaluate<Seen>(`look(${scene})`);
