// The life of a run in random order: steps that end in every way, programs that end in the middle, several
// programs on one run, projects in which nothing can be changed for a while, and people who change the record by
// hand. The model is only what the agent itself saw: which sessions there were, how often each was called,
// what it had cost, and which answers nobody has got yet.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { soon, TestClock } from '../../test/clock.js';
import { asAfterACrash, commitAll, newFolder, put } from '../../test/helpers.js';
import { random } from '../../test/random.js';
import type { Agent, Failure, Listener, Result, Session, Task } from './contract.js';
import type { RunRecord } from './records.js';
import { Run } from './run.js';
import { Folder } from './tree.js';

type Ending = 'done' | Failure | 'the program ends';
const ENDINGS: readonly Ending[] = [
  ...(['done', 'done', 'done', 'other', 'other', 'limit', 'no money'] as const),
  ...(['refused', 'lost session', 'the program ends'] as const),
];

/** What really happened, as only the agent knows it. */
class Truth {
  readonly sessions = new Map<string, { cost: number; calls: number }>();
  calls = 0;
  running = 0;
  mostAtOnce = 0;
  isCrashed = false;
  /** What a session has answered, by its purpose, until somebody gets it. */
  readonly answers = new Map<string, string>();
}

/** Projects in which nothing can be changed now, as when another program holds a file. */
const held = new Set<string>();

async function live(seed: number): Promise<void> {
  const r = random(seed);
  const truth = new Truth();
  const done: string[] = [];
  const about = () => `seed ${seed}: ${done.join(', ')}`;
  let folder = join(newFolder('run'), 'sessions');
  const project = newFolder();
  put(join(project, 'a.txt'), 'as it was');
  commitAll(project);
  const at = (name: string) => join(folder, name);

  const open = (id: string, task: Task, listener?: Listener): Session => {
    const known = truth.sessions.get(id);
    const ending = known || !id.startsWith('gone') ? r.pick(ENDINGS) : 'lost session';
    done.push(ending);
    const session = known ?? { cost: 0, calls: 0 };
    truth.sessions.set(id, session);
    session.calls++;
    truth.calls++;
    truth.running++;
    truth.mostAtOnce = Math.max(truth.mostAtOnce, truth.running);
    const work = async (): Promise<Result> => {
      await soon();
      listener?.onLine?.('a line', 'output');
      if (task.readOnly) put(join(task.folder, 'a.txt'), 'changed');
      if (ending === 'the program ends') {
        truth.isCrashed = true;
        await new Promise(() => undefined);
      }
      truth.running--;
      // It reports everything so far, and after some crashes nothing at all.
      const isTold = ending === 'done' || r.whole(4) > 0;
      if (isTold) session.cost += 1;
      const text = `answer ${truth.calls}`;
      if (ending === 'done')
        truth.answers.set(/do (\w+)/.exec(task.prompt)?.[1] ?? 'a purpose that is not there', text);
      const end = { text, cost: isTold ? session.cost : undefined };
      return ending === 'done'
        ? { ok: true, data: undefined, ...end }
        : { ok: false, failure: ending as Failure, reason: 'Made up.', ...end };
    };
    return {
      ...{ id, traces: { system: '', mark: '', programs: [] }, result: work() },
      ...{ look: () => Promise.resolve(), stop: () => Promise.resolve() },
    };
  };
  const agent: Agent = {
    name: 'Random agent',
    secrets: {},
    check: () => Promise.reject(new Error('Nobody checks this one.')),
    start: (task, listener) => open(`s-${truth.sessions.size + 1}`, task, listener),
    continue: (id, task, listener) => open(id, task, listener),
  };

  const newRun = (dollars?: number) =>
    new Run({
      ...{ agent, folder, clock: new TestClock() },
      ...(dollars === undefined ? {} : { limits: { dollars } }),
    });
  let runs = [newRun()];
  /** The record as it was, while it is broken or gone. */
  let backup: string | undefined;
  const readIf = (name: string) => (existsSync(at(name)) ? readFileSync(at(name), 'utf8') : '');

  /** What is on the disk now is what really happened. */
  const check = () => {
    expect(truth.mostAtOnce, about()).toBeLessThanOrEqual(1);
    if (backup !== undefined || truth.calls === 0) return;
    const record = JSON.parse(readIf('sessions.json')) as RunRecord;
    const told = record.sessions.map(({ id, cost = 0, parts }) => [id, cost, parts.length]);
    const real = [...truth.sessions].map(([id, { cost, calls }]) => [id, cost, calls]);
    expect(told, about()).toEqual(real);
    expect(record.sessions.map(({ number }) => number)).toEqual(real.map((_, i) => i + 1));
    expect(new Set(record.sessions.map(({ log }) => log)).size, about()).toBe(real.length);
  };

  const step = async () => {
    const most = r.whole(5) === 0 ? r.whole(6) : undefined;
    const run = most === undefined ? r.pick(runs) : newRunOrNone(most);
    if (!run) return;
    const isOver = most !== undefined && run.cost >= most;
    const purpose = r.pick(['one', 'two', 'three']);
    const readOnly = r.whole(2) === 0;
    const asked = { purpose, prompt: `do ${purpose}`, folder: project, readOnly };
    done.push(`${purpose}${readOnly ? ' reads' : ''}`);
    const files = () => ['sessions.json', 'sessions.txt', 'running.json'].map(readIf);
    const [calls, before] = [truth.calls, files()];
    const waiting = truth.answers.get(purpose);
    // Sometimes a second program wants the same run in the same moment.
    const other = r.whole(4) === 0 ? r.pick(runs) : undefined;
    const isHeld = r.whole(3) === 0;
    if (isHeld) {
      done.push('held');
      held.add(project);
    }
    const results = [run, ...(other && other !== run ? [other] : [])].map((one) =>
      one.step(asked).then(
        (result) => {
          if (result.outcome !== 'done') return result.outcome;
          // Whoever gets an answer gets the last one, and nobody gets it again.
          const isRight = truth.answers.get(purpose) === result.text;
          truth.answers.delete(purpose);
          return isRight ? `done ${result.text}` : `the wrong answer: ${result.text}`;
        },
        (error: unknown) => (error as Error).message,
      ),
    );
    const all = Promise.all(results);
    let ended: string[] | undefined;
    void all.then((outcomes) => (ended = outcomes));
    // The program can also end when the session is done, and only the comparison is left.
    const endsLater = isHeld && r.whole(2) === 0 && results.length === 1 && backup === undefined;
    const isAnswered = () => {
      const answer = truth.answers.get(purpose);
      return answer !== undefined && readIf('sessions.json').includes(`"${answer}"`);
    };
    while (ended === undefined && !truth.isCrashed && !(endsLater && isAnswered())) await soon();
    if (ended === undefined) {
      done.push('ends here');
      // Everything that this program had in its memory is gone, and only the files are left.
      const left = asAfterACrash(folder);
      // The old one is still there in this test, so it has to give up before somebody else goes on.
      const answer = truth.answers.get(purpose);
      if (!truth.isCrashed) await all;
      if (answer !== undefined) truth.answers.set(purpose, answer);
      folder = left;
      held.delete(project);
      Object.assign(truth, { running: 0, isCrashed: false });
      runs = [newRun()];
      return;
    }
    held.delete(project);
    if (backup !== undefined) {
      // Nobody works, and nobody writes anything, as long as the record is broken.
      for (const text of ended)
        expect(text, about()).toMatch(/cannot be read|not there any more|already going on/);
      expect([truth.calls, ...files()], about()).toEqual([calls, ...before]);
      return;
    }
    const outcomes = ended.filter((text) => !text.includes('already going on'));
    expect(outcomes.length, `${about()}: ${ended.join()}`).toBeGreaterThan(0);
    for (const text of outcomes) expect(text, about()).toMatch(/^(done answer \d+|failed|paused)$/);
    const { state } = JSON.parse(readIf('sessions.json')) as RunRecord;
    expect(['resting', 'paused'], about()).toContain(state.is);
    expect(readIf('sessions.txt').includes('Needs you:'), about()).toBe(state.is === 'paused');
    expect(existsSync(at('running.json')), about()).toBe(false);
    // With two programs, it is open which of them came first.
    if (ended.length === 1) {
      const [outcome = ''] = outcomes;
      if (isOver) expect(truth.calls, about()).toBe(calls);
      // What was answered before is given back, and nobody asks the agent again for that.
      if (waiting !== undefined) {
        expect(truth.calls, about()).toBe(calls);
        expect(['paused', `done ${waiting}`], about()).toContain(outcome);
        if (!isHeld) expect(outcome, about()).toBe(`done ${waiting}`);
      }
    }
    if (isHeld) return;
    expect(readFileSync(join(project, 'a.txt'), 'utf8'), about()).toBe('as it was');
    expect(existsSync(at('before')), about()).toBe(false);
  };

  /** Nobody can open a run whose record is broken. */
  const newRunOrNone = (dollars?: number) => {
    if (backup === undefined) return newRun(dollars);
    expect(() => newRun(dollars), about()).toThrow(/cannot be read|not there any more/);
    return undefined;
  };

  for (let i = 0; i < 14; i++) {
    const deed = r.whole(10);
    if (deed === 0) {
      done.push('open');
      const run = newRunOrNone();
      if (run) runs.push(run);
    } else if (deed === 1 && backup === undefined && truth.calls > 0) {
      backup = readIf('sessions.json');
      const how = r.pick(['cut', 'comma', 'gone', 'empty']);
      done.push(how);
      if (how === 'gone') rmSync(at('sessions.json'));
      else {
        const cut = backup.slice(0, r.whole(backup.length - 3));
        const text = { cut, comma: backup.replace(',', ''), empty: '' }[how] ?? '';
        writeFileSync(at('sessions.json'), text);
      }
    } else if (deed === 2 && backup !== undefined) {
      done.push('repair');
      writeFileSync(at('sessions.json'), backup);
      backup = undefined;
    } else await step();
    check();
  }
}

/** For longer runs by hand: how many, and where to begin. */
const COUNT = Number(process.env.LIVES ?? 12);
const FIRST = Number(process.env.SEED ?? Math.floor(Math.random() * 1e9));

beforeAll(() => {
  for (const name of ['remove', 'make', 'setMode'] as const) {
    // eslint-disable-next-line @typescript-eslint/unbound-method -- It is called with its object below.
    const real = Folder.prototype[name] as (...all: unknown[]) => void;
    vi.spyOn(Folder.prototype, name).mockImplementation(function (this: Folder, ...all: unknown[]) {
      const path = this.at('').toString();
      if ([...held].some((project) => path.endsWith(project)))
        throw new Error('Somebody holds it.');
      real.apply(this, all);
    });
  }
});
afterAll(() => {
  vi.restoreAllMocks();
});

describe('Every session is recorded', () => {
  it.each([0, 1, 2])('whatever happens to a run, and in whatever order (part %i)', async (part) => {
    for (let i = part; i < COUNT; i += 3) await live(FIRST + i);
  });
});
