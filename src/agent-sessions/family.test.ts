import { describe, expect, it } from 'vitest';
import { random } from '../../test/random.js';
import { Family, type Program } from './family.js';

const program = (pid: number, parent: number, started: number): Program => ({
  ...{ pid, parent, started, name: 'node' },
});

/** The numbers of the programs that belong to the family of the first one, after some looks. */
function belong(root: number, looks: { list: Program[]; asked: number }[], windows = true) {
  const family = new Family(root, { orphansKeepParent: windows });
  for (const { list, asked } of looks) family.learn(list, asked, true);
  return family.running(looks.at(-1)?.list ?? []).map(({ pid }) => pid);
}

describe('A program belongs to a session only when that is certain', () => {
  it('children and their children do', () => {
    const list = [program(1, 0, 10), program(4, 3, 30), program(3, 2, 25), program(2, 1, 20)];
    expect(belong(1, [{ list, asked: 40 }]).sort()).toEqual([1, 2, 3, 4]);
  });

  it('a stranger that is older than its seeming parent does not', () => {
    // Its real parent had the number 2 before, and ended long ago.
    const list = [program(1, 0, 10), program(2, 1, 20), program(9, 2, 5), program(8, 9, 30)];
    expect(belong(1, [{ list, asked: 40 }])).toEqual([1, 2]);
  });

  it('a child whose parent has ended does, when both were seen together', () => {
    const both = [program(1, 0, 10), program(2, 1, 20), program(3, 2, 25)];
    const later = [program(1, 0, 10), program(3, 2, 25)];
    expect(
      belong(1, [
        { list: both, asked: 30 },
        { list: later, asked: 60 },
      ]),
    ).toEqual([1, 3]);
  });

  it('what a later owner of the same number starts does not', () => {
    const before = [program(1, 0, 10), program(2, 1, 20)];
    // Number 2 has ended, was given to a stranger, and that one ended too.
    const gone = [program(1, 0, 10), program(7, 2, 50)];
    expect(
      belong(1, [
        { list: before, asked: 30 },
        { list: gone, asked: 60 },
      ]),
    ).toEqual([1]);
    const given = [program(1, 0, 10), program(2, 99, 45), program(7, 2, 50)];
    expect(
      belong(1, [
        { list: before, asked: 30 },
        { list: given, asked: 60 },
      ]),
    ).toEqual([1]);
  });

  it('where a lost child gets a new parent, the number of an ended one says nothing', () => {
    const before = [program(1, 0, 10), program(2, 1, 20)];
    const gone = [program(1, 0, 10), program(7, 2, 25)];
    expect(
      belong(
        1,
        [
          { list: before, asked: 30 },
          { list: gone, asked: 60 },
        ],
        false,
      ),
    ).toEqual([1]);
    expect(
      belong(
        1,
        [
          { list: before, asked: 30 },
          { list: gone, asked: 60 },
        ],
        true,
      ),
    ).toEqual([1, 7]);
  });

  it('the first program counts only while we hold on to it', () => {
    const family = new Family(1, { orphansKeepParent: true });
    const list = [program(1, 0, 10), program(2, 1, 20)];
    family.learn(list, 30, false);
    expect(family.running(list)).toEqual([]);
  });

  it('after we have ended, only what was started while we held on to the first program does', () => {
    const list = [
      ...[program(5, 1, 100), program(6, 5, 101), program(7, 6, 900)],
      // Older than the session, and from a time in which somebody else can have had the number.
      ...[program(8, 5, 99), program(9, 5, 500), program(10, 9, 501)],
    ];
    const first = { pid: 5, startedAfter: 100, startedBefore: 100, heldUntil: 500 };
    const known = (all: Program[]) => {
      const family = new Family([], { orphansKeepParent: true });
      family.learnFrom(first, all, 1000);
      family.learn(all, 1000, false);
      return family.running(all).map(({ pid }) => pid);
    };
    // The first one is still there, so all of its children are certain.
    expect(known(list)).toEqual([5, 6, 7, 9, 10]);
    expect(known(list.slice(1))).toEqual([6, 7]);
    // The number belongs to somebody else now.
    expect(known([program(5, 1, 400), ...list.slice(1)])).toEqual([6, 7]);
  });

  it('and this program itself never does', () => {
    const list = [program(1, 0, 10), program(process.pid, 1, 20)];
    expect(belong(1, [{ list, asked: 40 }])).toEqual([1]);
  });
});

// A small computer with only 12 numbers for programs, so that they are given out again all the time.
// Programs start others and end at random. Who really started whom is known here, and nowhere else.
describe('In random lives of a computer', () => {
  interface Real extends Program {
    ours: boolean;
  }

  function live(seed: number, windows: boolean) {
    const { next } = random(seed);
    const pick = <T>(all: T[]): T | undefined => all[Math.floor(next() * all.length)];
    let time = 100;
    const family = new Family(5, { orphansKeepParent: windows });
    let running: Real[] = [
      { ...program(1, 0, 1), ours: false },
      { ...program(5, 1, 50), ours: true },
    ];
    let found = 0;
    for (let step = 0; step < 150; step++) {
      // Between two events at least one unit passes. Nobody ends, gives its number away and starts a new
      // program within one.
      time += 1 + Math.floor(next() * 3);
      const what = next();
      if (what < 0.45) {
        const free = Array.from({ length: 12 }, (_, i) => i + 1).filter(
          (pid) => !running.some((p) => p.pid === pid),
        );
        const [pid, parent] = [pick(free), pick(running)];
        if (pid !== undefined && parent)
          running.push({ ...program(pid, parent.pid, time), ours: parent.ours });
      } else if (what < 0.75) {
        const ending = pick(running.filter(({ pid }) => pid !== 1 && pid !== 5));
        running = running.filter((p) => p !== ending);
        // Everywhere but on Windows, the first program of the computer takes over what is lost.
        if (!windows)
          running = running.map((p) => (p.parent === ending?.pid ? { ...p, parent: 1 } : p));
      } else {
        // Between the question and the answer, others go on. So the list can be newer than the time.
        const asked = time - Math.floor(next() * 3);
        family.learn(running, asked, true);
        const theirs = family.running(running) as Real[];
        const wrong = theirs.filter(({ ours }) => !ours);
        const place = `live(${seed}, ${windows}), step ${step}`;
        if (wrong.length) throw new Error(`A stranger, in ${place}: ${JSON.stringify(wrong)}`);
        // Whoever has a line of living parents up to the first one is always found.
        const line = (p: Real): boolean => {
          const parent = running.find((q) => q.pid === p.parent && q.started <= p.started);
          return p.pid === 5 || (parent !== undefined && parent.ours && line(parent));
        };
        const sure = running.filter((p) => p.ours && line(p));
        const missed = sure.filter((p) => !theirs.includes(p));
        if (missed.length) throw new Error(`Missed, in ${place}: ${JSON.stringify(missed)}`);
        found += theirs.length;
      }
    }
    return found;
  }

  it.each([
    ['Windows', true],
    ['other systems', false],
  ])(
    'no stranger is ever taken for a child, and no child with a living parent is missed: %s',
    (_, windows) => {
      let found = 0;
      // The seed is in the message of a failure, and "live(seed, ...)" repeats that one.
      for (let seed = 1; seed <= 1000; seed++) found += live(seed, windows);
      expect(found).toBeGreaterThan(30_000);
    },
  );
});
