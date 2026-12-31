// Runs in the browser. It shows one step of a scene at a time, and lets things move from one step to the next.
//
// The still pictures of all steps are on the page. A chosen step shows its still picture at once, and only
// then its things come from where they were in the step before. So a jump, a fast double click or a step back
// only ends what moves, and what is left is always a still picture. The browser moves everything, also when
// somebody pauses or changes the size of the window.
import { controls } from './words.ts';

// How long it takes, in milliseconds: things move, something new appears, something travels along its arrow
// once, and the hand of the clock goes around once.
const MOVE = 1000;
const APPEAR = 350;
const TRAVEL = 2600;
const TURN = 8000;

/** One still picture, with its things from back to front by their names. */
interface Picture {
  svg: Element;
  layer: Element;
  things: ReadonlyMap<string, SVGGElement>;
}
type Frames = Keyframe[] | PropertyIndexedKeyframes;
type Play = (part: Element, frames: Frames, options: KeyframeAnimationOptions) => Animation;

function find(place: Element, selector: string): Element {
  const one = place.querySelector(selector);
  if (!one) throw new Error(`A scene has no "${selector}".`);
  return one;
}

/** The two sections of a step. Both move, so the size of the window may change at any time. */
const picturesOf = (step: Element): Picture[] =>
  [...step.querySelectorAll('svg')].map((svg) => {
    const things = [...svg.querySelectorAll<SVGGElement>('.things > g')];
    return {
      svg,
      layer: find(svg, '.things'),
      things: new Map(things.map((one) => [one.dataset.id ?? '', one])),
    };
  });

const numbersIn = (text = '') => (text.match(/-?[\d.]+/g) ?? []).map(Number);
const at = (x: number, y: number) => `translate(${x}px, ${y}px)`;
const placeOf = (thing: Element) => numbersIn(thing.getAttribute('transform') ?? '');

/** From one place to another: along a row of tiles it slides, and everywhere else it flies. */
function way([ax = 0, ay = 0]: number[], [bx = 0, by = 0]: number[], lift?: string): Keyframe[] {
  const [dx, dy] = [bx - ax, by - ay];
  const isRow = Math.abs(Math.abs(dx) - 2 * Math.abs(dy)) < 1;
  const high = lift === undefined ? (isRow ? 0 : 40) : Number(lift);
  return Array.from({ length: 13 }, (_, index) => {
    const t = index / 12;
    return { transform: at(ax + dx * t, ay + dy * t - 4 * high * t * (1 - t)) };
  });
}

/** Lets the things of a picture come from where they were in the one before. Says how long all of it takes. */
function move(before: Picture | undefined, now: Picture, play: Play): number {
  const all: Animation[] = [];
  for (const [name, thing] of before?.things ?? [])
    if (!now.things.has(name)) {
      const gone = thing.cloneNode(true) as Element;
      now.layer.append(gone);
      all.push(play(gone, { opacity: [1, 0] }, { duration: APPEAR, fill: 'forwards' }));
    }
  let delay = 0;
  for (const [name, thing] of now.things) {
    const old = before?.things.get(name);
    const { from, lift } = thing.dataset;
    const [start, end] = [old ? placeOf(old) : numbersIn(from), placeOf(thing)];
    if (!start.length) all.push(play(thing, { opacity: [0, 1] }, { duration: APPEAR }));
    else if (String(start) !== String(end)) {
      // What moves is above everything else, so nothing has to be sorted on the way.
      now.layer.append(thing);
      all.push(play(thing, way(start, end, lift), { duration: MOVE, easing: 'ease-in-out' }));
      delay = MOVE - 100;
    }
  }
  void Promise.all(all.map(({ finished }) => finished)).then(
    () => {
      tidy(now);
    },
    // Somebody stopped it, and has tidied up.
    () => undefined,
  );
  // Words, arrows and lines come when the things are there. Those that were there before stay.
  const parts = '.label, .way, .need';
  const known = [...(before?.svg.querySelectorAll(parts) ?? [])].map((one) => one.outerHTML);
  for (const part of now.svg.querySelectorAll(parts))
    if (!known.includes(part.outerHTML))
      play(part, { opacity: [0, 1] }, { duration: APPEAR, delay, fill: 'backwards' });
  return delay + APPEAR;
}

/** Makes it the still picture again: without what is gone, and in the order from back to front. */
const tidy = ({ layer, things }: Picture) => {
  layer.replaceChildren(...things.values());
};

/** What goes on for as long as a step is shown: travelers on their arrows, and the hand of the clock. */
function travel({ svg }: Picture, delay: number, play: Play): void {
  const forever = { delay, iterations: Infinity, fill: 'backwards' } as const;
  for (const traveler of svg.querySelectorAll('.traveler')) {
    // An arrow is one curve: its start, the point that bends it, and its end.
    const line = traveler.previousElementSibling?.querySelector('.strip')?.getAttribute('d') ?? '';
    const [ax = 0, ay = 0, cx = 0, cy = 0, bx = 0, by = 0] = numbersIn(line);
    const frames = Array.from({ length: 21 }, (_, index) => {
      const [t, rest] = [index / 20, 1 - index / 20];
      const on = (a: number, c: number, b: number) =>
        rest * rest * a + 2 * rest * t * c + t * t * b;
      return {
        transform: at(on(ax, cx, bx), on(ay, cy, by)),
        opacity: Math.min(1, t * 8, rest * 8),
      };
    });
    play(traveler, frames, { ...forever, duration: TRAVEL });
  }
  for (const hand of svg.querySelectorAll('.thing:not(.plain) .hand'))
    play(hand, { transform: ['rotate(0deg)', 'rotate(360deg)'] }, { ...forever, duration: TURN });
}

const KEYS: Readonly<Record<string, string>> = {
  arrowleft: 'back',
  arrowright: 'next',
  r: 'replay',
  p: 'pause',
};

function start(scene: HTMLElement): void {
  const steps = [...scene.querySelectorAll('.steps > li')].map((item) => ({
    item,
    pictures: picturesOf(item),
  }));
  const choices = [...scene.querySelectorAll('.line button')];
  const [back, next, pause] = ['back', 'next', 'pause'].map((name) =>
    find(scene, `[data-do="${name}"]`),
  );
  const said = find(scene, '.said');
  const less = matchMedia('(prefers-reduced-motion: reduce)');
  let now = 0;
  let isPaused = false;
  let running: Animation[] = [];

  const play: Play = (part, frames, options) => {
    const animation = part.animate(frames, options);
    running.push(animation);
    return animation;
  };
  /** Ends every movement. What is left is the still picture of the step. */
  function stop(): void {
    for (const one of running) one.cancel();
    running = [];
    steps[now]?.pictures.forEach(tidy);
  }
  /** Shows a step as it is in the end. */
  function show(step: number): void {
    stop();
    now = step;
    for (const [index, { item }] of steps.entries()) {
      item.classList.toggle('now', index === now);
      if (index === now) choices[index]?.setAttribute('aria-current', 'step');
      else choices[index]?.removeAttribute('aria-current');
    }
    // They stay buttons that can be reached, so nobody who uses keys loses their place at the end.
    back?.setAttribute('aria-disabled', String(now === 0));
    next?.setAttribute('aria-disabled', String(now === steps.length - 1));
  }
  /** Plays the way from another step to this one, and then what goes on in it. */
  function come(from: number): void {
    for (const [index, picture] of (steps[now]?.pictures ?? []).entries())
      travel(picture, move(steps[from]?.pictures[index], picture, play), play);
  }
  function goOn(): void {
    for (const picture of steps[now]?.pictures ?? []) travel(picture, 0, play);
  }

  function choose(step: number): void {
    const [before, chosen] = [now, steps[step]];
    if (!chosen || step === now) return;
    show(step);
    const words = [...chosen.item.querySelectorAll('.words p')].slice(0, 2);
    said.textContent = [
      `${choices[step]?.getAttribute('aria-label') ?? ''}.`,
      ...words.map((one) => one.textContent.trim()),
    ].join(' ');
    if (!isPaused) come(before);
  }
  function setPaused(on: boolean): void {
    isPaused = on;
    if (pause) pause.textContent = on ? controls.goOn : controls.pause;
  }
  const actions: Readonly<Record<string, () => void>> = {
    back: () => {
      choose(now - 1);
    },
    next: () => {
      choose(now + 1);
    },
    // Whoever wants to see it again wants to see it move.
    replay: () => {
      setPaused(false);
      stop();
      come(now - 1);
    },
    pause: () => {
      setPaused(!isPaused);
      // What has ended already would begin again.
      const held = running.filter(
        ({ playState }) => playState === (isPaused ? 'running' : 'paused'),
      );
      for (const one of held)
        if (isPaused) one.pause();
        else one.play();
      if (!isPaused && !held.length) goOn();
    },
  };

  scene.addEventListener('click', ({ target }) => {
    const button = target instanceof Element ? target.closest('button') : null;
    if (!button) return;
    if (choices.includes(button)) choose(choices.indexOf(button));
    else actions[button.dataset.do ?? '']?.();
  });
  scene.addEventListener('keydown', (event) => {
    // With another key it belongs to the browser, such as "back" to the last page or "print".
    if (less.matches || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const action = actions[KEYS[event.key.toLowerCase()] ?? ''];
    if (!action) return;
    event.preventDefault();
    action();
  });
  // Then the still pictures of all steps are there again, see page.css.
  less.addEventListener('change', () => {
    stop();
    if (!less.matches && !isPaused) goOn();
  });

  show(0);
  // So that a click anywhere into the scene is enough for the keys.
  scene.tabIndex = -1;
  scene.classList.add('plays');
  if (!less.matches) goOn();
}

document.querySelectorAll<HTMLElement>('.scene').forEach(start);
