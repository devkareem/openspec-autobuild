// Plays with the scenes like somebody who clicks around at random, and compares after each click what is shown
// with what has to be there. At the end of each life, every picture has to be the still picture again.
//
//   SEED=17 LIVES=1 pnpm exec vitest run test/site/movement.random.test.ts    repeats one life
//   LIVES=500 pnpm exec vitest run test/site/movement.random.test.ts         plays many
import { afterAll, beforeAll, expect, it } from 'vitest';
import { scenes } from '../../site/src/scenes/short.ts';
import { controls, words } from '../../site/src/scenes/words.ts';
import { random } from '../random.js';
import { stillsOf, watch, type Seen } from './moving.js';
import { openWebsite, size, type Website } from './visitor.js';
import { website } from './website.js';

const COUNT = Number(process.env.LIVES ?? 20);
const FIRST = Number(process.env.SEED ?? Math.floor(Math.random() * 1e9));
const names = ['main', 'stuck', 'waiting', 'outside'] as const;

let site: Website | undefined;
beforeAll(async () => {
  site = await openWebsite(website());
});
afterAll(() => site?.close());

/** What is known about a scene after a click. */
interface Model {
  step: number;
  isPaused: boolean;
}

it(`a scene is always at the step that was chosen (SEED=${FIRST})`, async () => {
  if (!site) throw new Error('The website is not open.');
  await watch(site, await stillsOf(site), { viewport: size(1280) }, async (page) => {
    // Each scene goes on from life to life, so a failure also names where it began.
    for (let seed = FIRST; seed < FIRST + COUNT; seed++) {
      const { whole, pick, next } = random(seed);
      const scene = whole(names.length);
      const { steps } = words[names[scene] ?? 'main'];
      const last = steps.length - 1;
      const done: string[] = [];
      const model: Model = { step: whole(last + 1), isPaused: false };
      // A new size makes the browser draw everything again, so not every life has one.
      if (next() < 0.3) await page.setViewportSize(size(pick([360, 700, 1280])));
      // A known beginning, whatever the life before has left.
      await page.evaluate(`press(${scene}, 'replay'), press(${scene}, '${model.step + 1}')`);
      const life: { action: string; expected: Model }[] = [];
      for (let count = 0; count < 5 + whole(20); count++) {
        const action = pick(['next', 'next', 'back', 'choose', 'replay', 'pause', 'time', 'end']);
        let code: string;
        if (action === 'choose') {
          model.step = whole(last + 1);
          code = `press(${scene}, '${model.step + 1}')`;
        } else if (action === 'time') {
          // Time goes on for what is not held, and is seldom right at an end.
          code = `for (const one of document.getAnimations()) if (one.playState === 'running') one.currentTime += ${whole(900)}`;
        } else if (action === 'end') code = 'await end()';
        else {
          if (action === 'next') model.step = Math.min(last, model.step + 1);
          if (action === 'back') model.step = Math.max(0, model.step - 1);
          if (action === 'replay') model.isPaused = false;
          if (action === 'pause') model.isPaused = !model.isPaused;
          const key = { next: 'ArrowRight', back: 'ArrowLeft', replay: 'r', pause: 'p' }[action];
          code =
            next() < 0.5
              ? `press(${scene}, '${action}')`
              : `sceneAt(${scene}).dispatchEvent(new KeyboardEvent('keydown', { key: '${key ?? ''}', bubbles: true }))`;
        }
        life.push({ action: code, expected: { ...model } });
      }
      const wrong = await page.evaluate<{
        at: number;
        shown: Seen;
        pause: string;
        runs: number;
      } | null>(
        `(async () => {
          // Only what runs comes to its end. What is held stays.
          const end = async () => {
            for (const one of document.getAnimations())
              if (one.playState === 'running' && Number.isFinite(one.effect.getComputedTiming().endTime)) one.finish();
            await new Promise((done) => setTimeout(done));
          };
          const expected = ${JSON.stringify(life.map(({ expected }) => ({ step: steps[expected.step]?.id, isPaused: expected.isPaused })))};
          const state = (at) => {
            const scene = sceneAt(${scene});
            const runs = document.getAnimations().filter((one) => one.playState === 'running' && scene.contains(one.effect.target)).length;
            const pause = scene.querySelector('[data-do=pause]').textContent;
            const shown = look(${scene});
            const { step, isPaused } = expected[at];
            const text = scene.querySelector('.line [aria-current]').getAttribute('aria-label');
            const right = shown.steps.length === 1 && shown.steps[0] === step && shown.words.includes(text.replace(/^Step \\d+: /, ''))
              && pause === (isPaused ? '${controls.goOn}' : '${controls.pause}') && !(isPaused && runs);
            return right ? null : { at, shown, pause, runs };
          };
          let wrong = null;
          ${life.map(({ action }, at) => `if (!wrong) { ${action}; wrong = state(${at}); }`).join('\n')}
          return wrong;
        })()`,
      );
      done.push(...life.map(({ action }) => action));
      const how = `SEED=${seed} LIVES=1, scene "${names[scene] ?? ''}", width ${page.viewportSize()?.width ?? 0}`;
      if (wrong)
        expect.fail(
          `${how}: after "${done.slice(0, wrong.at + 1).join('; ')}" it should be ${JSON.stringify(life[wrong.at]?.expected)}, and was ${JSON.stringify({ steps: wrong.shown.steps, pause: wrong.pause, runs: wrong.runs })}.`,
        );
      // Sometimes the setting of the system changes in the middle of it.
      if (next() < 0.3) {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.emulateMedia({ reducedMotion: 'no-preference' });
      }
      // Whatever happened: the step that was shown last ends as its still picture, in both sections.
      const left = await page.evaluate<string[]>(`(async () => {
        const item = sceneAt(${scene}).querySelector('.now');
        if (sceneAt(${scene}).querySelector('[data-do=pause]').textContent === '${controls.goOn}') press(${scene}, 'pause');
        await settle();
        return [...sceneAt(${scene}).querySelectorAll('.steps > li')].flatMap((one) => [...one.querySelectorAll('svg')]
          .filter((svg) => svg.outerHTML !== stills[one.id + ' ' + svg.getAttribute('class')]).map((svg) => one.id + ' ' + svg.getAttribute('class')));
      })()`);
      expect(left, `${how}: ${done.join('; ')}`).toEqual([]);
    }
  });
  // Without several steps in each scene, nothing was tested.
  for (const name of names) expect(scenes[name].steps.length).toBeGreaterThan(2);
});
