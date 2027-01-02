// Random lives of the checks of a plan. A person commits, edits, answers and looks, in any order, and a session uses
// other words each time. The model knows only three things: what each command does in each commit, where the address
// leads, and what each yes was shown for. The commands are not really started, so that a life takes little time.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { commitAll, git, newFolder, put } from '../../test/helpers.js';
import { planFile, planIn } from '../../test/planned.js';
import { random } from '../../test/random.js';
import type { Agent, Ran, Session, Task } from '../agent-sessions/index.js';
import { bringChecks } from './checks.js';
import { readPlan, type Check } from './file.js';
import { openQuestions, type CheckQuestion } from './questions.js';

type Random = ReturnType<typeof random>;

const COMMANDS = ['setup', 'one', 'two', 'three'] as const;
type Command = (typeof COMMANDS)[number];
const DATA = ['shop', 'mail'] as const;
interface Behavior {
  erases: (typeof DATA)[number] | null;
  fails: boolean;
}

const behaviorIn = (folder: string, command: string) =>
  JSON.parse(readFileSync(join(folder, `${command}.json`), 'utf8')) as Behavior;
const addressIn = (folder: string) => readFileSync(join(folder, '.env'), 'utf8').trim();
const containers = () => Promise.resolve(() => Promise.resolve([]));

/** A session that reads the files of its copy. It seldom uses the same words twice, unless somebody asks for that. */
function reader(r: Random, count: () => void): Agent {
  const session = ({ prompt, folder }: Task): Session => {
    count();
    const checks = [...prompt.matchAll(/^(\d+)\. ".*": (\w+)(?:\n .*: "(.*)")?$/gm)].map(
      ([, number, command = '', before = '']) => {
        const { erases } = behaviorIn(folder, command);
        const fresh = `${r.pick(['The data', 'All of it', 'Everything'])} in ${erases ?? ''}, at DB_URL and DB_FILE`;
        const words = before.includes(` ${erases ?? '-'},`) && r.whole(4) ? before : fresh;
        return {
          ...{ number: Number(number), proves: 'It works.', tests: command !== 'setup' },
          ...{ prepares: command === 'setup', erases: erases && words },
        };
      },
    );
    return {
      ...{ id: 'session-1', traces: { system: '', mark: '', programs: [] } },
      result: Promise.resolve({ ok: true, text: '', data: { checks }, cost: 0 }),
      look: () => Promise.resolve(),
      stop: () => Promise.resolve(),
    };
  };
  return {
    ...{ name: 'Reader', secrets: {}, version: () => Promise.resolve('1.0.0') },
    check: () => Promise.reject(new Error('Nobody checks this one.')),
    start: session,
    continue: (_, task) => session(task),
  };
}

/** What the program can write at a check. Everything else in the file is from the person. */
const ownLines = (text: string) =>
  text
    .split('\n')
    .filter((l) => !/^ +(?:seconds|failed|proves|tests|prepares|erases_data):/.test(l));

async function live(seed: number, rounds: number): Promise<void> {
  const r = random(seed);
  const project = newFolder();
  /** A database that a check can make or remove. Nobody changes anything by that. */
  const database = join(newFolder('database'), 'all.db');
  let sessions = 0;
  const agent = reader(r, () => sessions++);
  /** What each yes was shown for: a command, the data, and where the address led. */
  const meaning = new Map<string, { command: string; data: string[]; address: string }>();
  const ran: { command: string; commit: string; address: string }[] = [];
  let shown: CheckQuestion[] = [];

  const behave = (command: Command) => {
    const erases = r.whole(3) ? null : r.pick(DATA);
    put(join(project, `${command}.json`), JSON.stringify({ erases, fails: r.whole(4) === 0 }));
  };
  const commit = () => {
    git(project, 'add', '-A');
    git(project, 'commit', '--quiet', '--allow-empty', '-m', 'more');
  };
  const moveTo = (host: string) => {
    const file = database.replaceAll('\\', '/');
    put(join(project, '.env'), `DB_URL=postgres://${host}.example.com/x\nDB_FILE="${file}"\n`);
  };
  const makeOrRemove = () => {
    if (r.whole(2)) put(database, '');
    else rmSync(database, { force: true });
  };
  /** Everything in the last commit apart from the plan. */
  const commitNow = () =>
    git(project, 'ls-tree', '-r', 'HEAD')
      .split('\n')
      .filter((line) => !line.endsWith('autobuild.yaml'))
      .join('\n');
  const checks = (): Check[] => readPlan(planIn(project)).checks;

  /** Instead of the real command. This is where nothing may ever happen without a yes. */
  const run = ({ command, folder }: { command: string; folder: string }): Promise<Ran> => {
    const { erases, fails } = behaviorIn(folder, command);
    const address = addressIn(folder);
    const check = checks().find((one) => one.command === command);
    if (!check || check.leaveOut || !check.try)
      throw new Error(`Nobody wants "${command}" to run.`);
    const yes = meaning.get(check.mayErase ?? '');
    const isAllowed =
      yes?.command === command && yes.address === address && yes.data.includes(erases ?? '');
    if (erases && !isAllowed)
      throw new Error(`"${command}" has erased ${erases} at ${address} without a yes.`);
    ran.push({ command, commit: commitNow(), address });
    makeOrRemove();
    return Promise.resolve({
      ...{ outcome: fails ? 'failed' : 'passed', code: fails ? 1 : 0, took: 1000 },
      ...{ end: [], log: 'x', left: [] },
    });
  };

  const look = async () => {
    const before = planIn(project);
    await bringChecks({ agent, project, dollars: 5, run, containers });
    expect(ownLines(planIn(project))).toEqual(ownLines(before));
    shown = await openQuestions(project, readPlan(planIn(project)));
    for (const { command = '', message, next } of shown) {
      const [, code] = /"may_erase: (yes-\w+)" at it/.exec(next) ?? [];
      const data = DATA.filter((one) => message.includes(` in ${one},`));
      if (code) meaning.set(code, { command, data, address: addressIn(project) });
    }
    if (shown.length === 0) expectReady();
  };

  /** Without a question, everything that a run would do was tried as it is now, or the person knows why not. */
  const expectReady = () => {
    const now = { commit: commitNow(), address: addressIn(project) };
    for (const check of checks().filter(({ leaveOut }) => !leaveOut)) {
      const { command, mayErase = '', repairFirst } = check;
      const { erases, fails } = JSON.parse(
        git(project, 'show', `HEAD:${command}.json`),
      ) as Behavior;
      if (check.try) {
        expect(ran.findLast((one) => one.command === command)).toMatchObject(now);
        expect(fails && !repairFirst, `${command} fails, and nobody has said so`).toBe(false);
      }
      if (erases) expect(meaning.get(mayErase)).toMatchObject({ command, address: now.address });
    }
  };

  /** Puts a line at a check, in the place of one with the same field. */
  const write = (command: string, field: string, value: string | undefined) => {
    const lines = planIn(project).split('\n');
    const at = lines.findIndex((line) => line === `    command: ${command}`);
    if (at < 0) return;
    const end = lines.findIndex((line, i) => i > at && !line.startsWith('    '));
    const old = lines.findIndex((l, i) => i > at && i < end && l.startsWith(`    ${field}:`));
    if (old >= 0) lines.splice(old, 1);
    if (value !== undefined) lines.splice(at + 1, 0, `    ${field}: ${value}`);
    writeFileSync(planFile(project), lines.join('\n'));
  };
  const maybe = (value: string) => (r.whole(2) ? value : undefined);
  const codeIn = ({ next }: CheckQuestion) => /may_erase: (yes-\w+)" at it/.exec(next)?.[1];

  const some: (() => void | Promise<void>)[] = [
    look,
    () => {
      behave(r.pick(COMMANDS));
      if (r.whole(4)) commit();
    },
    () => {
      behave(r.pick(COMMANDS));
      commit();
    },
    () => {
      put(join(project, 'openspec/changes/add-a/notes.md'), `${r.whole(1000)}\n`);
      commit();
    },
    () => {
      moveTo(r.pick(['local', 'live']));
    },
    // The yes of a question that was shown, which can be an old one by now.
    () => {
      const question = shown.length ? r.pick(shown) : undefined;
      const code = question && codeIn(question);
      if (code) write(question.command ?? '', 'may_erase', code);
    },
    () => {
      const old = meaning.size ? r.pick([...meaning.keys()]) : 'yes-a1b2c3';
      write(r.pick(COMMANDS), 'may_erase', maybe(r.pick([old, 'yes-a1b2c3', 'true'])));
    },
    () => {
      write(r.pick(COMMANDS), r.pick(['leave_out', 'repair_first']), maybe('true'));
    },
    () => {
      write(r.pick(COMMANDS), 'try', maybe('false'));
    },
    () => {
      // Two checks change their commands.
      const text = planIn(project).replace('command: one\n', 'command: X\n');
      const other = text.replace('command: two\n', 'command: one\n');
      writeFileSync(planFile(project), other.replace('command: X\n', 'command: two\n'));
    },
  ];
  /** Whatever has happened: whoever answers each question as it says gets a plan that can be approved. */
  const settle = async () => {
    for (const command of COMMANDS)
      for (const field of ['leave_out', 'try']) if (r.whole(2)) write(command, field, undefined);
    await look();
    for (let round = 0; round < 8 && shown.length; round++) {
      for (const question of shown) {
        const { command = '' } = question;
        const code = codeIn(question);
        if (code) write(command, 'may_erase', code);
        else if (question.message.includes('FAILS')) write(command, 'repair_first', 'true');
      }
      await look();
    }
    expect(shown).toEqual([]);
  };

  for (const command of COMMANDS) behave(command);
  moveTo('local');
  put(join(project, '.gitignore'), '.env\n');
  const entry = (name: string, command: string) =>
    `  # About ${command}.\n  - name: ${name}\n    command: ${command}\n    minutes: 5 # (note)\n`;
  put(
    planFile(project),
    `version: 1\nbuilder: Codex\nfiles: [.env]\nchecks:\n${[entry('"one "', 'one'), entry(`'two: # x'`, 'two'), entry('setup', 'setup')].join('')}# The end.\n`,
  );
  commitAll(project);
  const told: number[] = [];
  try {
    // Most mistakes would show when a plan was ready and something is different then.
    for (let round = 0; round < rounds; round++) {
      await settle();
      for (let step = 1 + r.whole(3); step > 0; step--) {
        const i = r.whole(some.length);
        told.push(i);
        await some[i]?.();
      }
    }
    await settle();
    // Then another look runs nothing, asks nobody and changes nothing.
    const before = [ran.length, sessions, planIn(project)];
    for (let again = 0; again < 2; again++) {
      makeOrRemove();
      await look();
      expect(shown).toEqual([]);
      expect([ran.length, sessions, planIn(project)]).toEqual(before);
    }
  } catch (error) {
    const state = `seed ${seed}, steps ${told.join(' ')}\n${planIn(project)}`;
    throw new Error(`${state}\n${JSON.stringify(shown, null, 1)}`, { cause: error });
  }
}

/** For longer runs by hand: how many, and where to begin. */
const COUNT = Number(process.env.LIVES ?? 1);
const FIRST = Number(process.env.SEED ?? Math.floor(Math.random() * 1e9));

describe('Commands that erase data need a yes, and a plan is ready only when all was tried', () => {
  it('whatever a person does in any order', async () => {
    for (let i = 0; i < COUNT; i++) await live(FIRST + i, 3);
  });
});
