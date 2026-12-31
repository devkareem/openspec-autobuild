// Whole runs with Codex. What keeps a run alive is the same for every agent and tested with the scripted one.
// This shows that Codex gives it all that it needs.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { claude, claudeStandIn } from '../../test/claude-code.js';
import { soon, TestClock } from '../../test/clock.js';
import { codexComplaint, codexPlays, codexRecording, codexStandIn } from '../../test/codex.js';
import { asAfterACrash, newFolder } from '../../test/helpers.js';
import { project, truthOf } from '../../test/reviewer.js';
import type { Play } from '../../test/scripted-agent/play.js';
import { builders } from './builders.js';
import { claudeCode } from './claude-code.js';
import { HOUR, MINUTE, SECOND } from './clock.js';
import { codex } from './codex.js';
import type { Agent } from './contract.js';
import { Run, type Limits } from './run.js';
import type { State } from './records.js';

const works = (...then: Play[]) => [...codexPlays.begins(), ...codexPlays.says('I work.'), ...then];
const done = () => [...codexPlays.begins(), ...codexPlays.ends('Done.')];
const FIRST = '00000000-0000-4000-8000-000000000001';

function runWith(agent: Agent, clock: TestClock, limits: Limits = {}) {
  const states: State[] = [];
  const settings = {
    ...{ agent, clock, limits, folder: join(newFolder('run'), 'sessions') },
    onState: (state: State) => states.push(state),
  };
  const step = { purpose: 'build add-greeting', prompt: 'Build it.', folder: newFolder() };
  const file = (name: string) => readFileSync(join(settings.folder, name), 'utf8');
  return {
    ...{ states, settings, step, run: new Run(settings), file },
    /** Until the first session has said this, so that no time passes before it works. */
    said: async (text: string) => {
      const steps = '001-build-add-greeting.txt';
      while (!existsSync(join(settings.folder, steps)) || !file(steps).includes(text)) await soon();
    },
  };
}

function setUp(calls: Play[][], limits?: Limits) {
  const clock = new TestClock();
  const stand = codexStandIn({ calls });
  return { ...runWith(codex({ env: stand.env, clock }), clock, limits), ...stand, clock };
}

/** The names of all parts of a record, however deep they are. */
const partsOf = (value: unknown, at = ''): string[] =>
  typeof value === 'object' && value !== null
    ? Object.entries(value).flatMap(([key, inner]) => [
        `${at}${key}`,
        ...partsOf(inner, `${at}${key}.`),
      ])
    : [];

describe('Codex can run a session', () => {
  it('The same task with both', async () => {
    const clock = new TestClock();
    const uses = { command: 'echo hello' };
    const ofClaude = claudeStandIn({
      calls: [[...claude.init(), ...claude.uses('Bash', uses), ...claude.result()]],
    });
    const ofCodex = codexStandIn({
      calls: [[...works(), ...codexPlays.runs(uses.command), ...codexPlays.ends('Done.')]],
    });
    const records = [];
    for (const agent of [claudeCode({ env: ofClaude.env }), codex({ env: ofCodex.env, clock })]) {
      const { run, step, file } = runWith(agent, clock);
      expect(await run.step(step)).toMatchObject({ outcome: 'done' });
      records.push({
        json: JSON.parse(file('sessions.json')) as unknown,
        text: file('sessions.txt'),
      });
    }
    const [first, second] = records;
    expect(partsOf(second?.json)).toEqual(partsOf(first?.json));
    expect(partsOf(first?.json)).toContain('sessions.0.agentVersion');
    expect(first?.json).toMatchObject({
      sessions: [{ agent: 'Claude Code', agentVersion: '2.1.358' }],
    });
    expect(second?.json).toMatchObject({ sessions: [{ agent: 'Codex', agentVersion: '0.180.0' }] });
    expect(first?.text).toMatch(/\n {3}Claude Code 2\.1\.358, 2026-/);
    expect(second?.text).toMatch(/\n {3}Codex 0\.180\.0, 2026-/);
  });

  describe('Going on after a crash', () => {
    const crash: Play[] = [{ complain: 'Error: it broke\n' }, { exit: 134 }];

    it('the same session goes on', async () => {
      const { run, step, received, file } = setUp([works(...crash), done()]);
      expect(await run.step(step)).toMatchObject({ outcome: 'done', text: 'Done.', session: 1 });
      expect(received()[1]).toMatchObject({ sessionId: FIRST });
      expect(received()[1]?.prompt).toMatch(/Look at the state of the work first[^]*Build it\./);
      expect(file('sessions.txt')).toMatch(/Ended early at .*: .*Error: it broke/);
    });

    it('also after the computer was started again', async () => {
      const setup = setUp([works({ waitFor: 'never' }), done(), done()]);
      const { run, step, settings, clock, received, said } = setup;
      const result = run.step(step);
      await said('I work.');
      await clock.passUntil(5 * SECOND, () => run.record.worked >= MINUTE);
      // What is on the disk now is all that is left then.
      const left = asAfterACrash(settings.folder);
      const later = new Run({ ...settings, folder: left });
      expect(await later.step(step)).toMatchObject({ outcome: 'done', session: 1 });
      expect(later.record.sessions[0]?.parts.map(({ outcome }) => outcome)).toEqual([
        'other',
        'done',
      ]);
      // Here the first program is still there, and its agent was stopped. So it goes on too.
      await result;
      expect(received().map(({ sessionId }) => sessionId)).toEqual([undefined, FIRST, FIRST]);
    });

    it('and a new one gets the task when Codex no longer knows it', async () => {
      const calls = [works(...crash), codexComplaint('unknown-session'), done()];
      const { run, step, received } = setUp(calls);
      expect(await run.step(step)).toMatchObject({ outcome: 'done', session: 2 });
      expect(received().map(({ sessionId }) => sessionId)).toEqual([undefined, FIRST, undefined]);
      expect(received()[2]?.prompt).toMatch(/^Build it\.\n\nAnother session has already begun/);
    });
  });

  describe('A session whose context is full cannot be continued', () => {
    const full = (...before: Play[]) => [...before, ...codexRecording('too-long', 1)];

    it('so a new one gets the task', async () => {
      const works = [...codexPlays.begins(), ...codexPlays.says('I work.')];
      // It is continued once, because Codex can sometimes make room by itself.
      const { run, step, received } = setUp([full(...works), full(), done()]);
      expect(await run.step(step)).toMatchObject({ outcome: 'done', session: 2 });
      expect(received().map(({ sessionId }) => sessionId)).toEqual([undefined, FIRST, undefined]);
      expect(received()[2]?.prompt).toMatch(/^Build it\.\n\nAnother session has already begun/);
    });

    it('and a task that is too long for every session fails with the reason', async () => {
      const { run, step, received } = setUp(Array.from({ length: 9 }, () => full()));
      expect(await run.step(step)).toMatchObject({
        ...{ outcome: 'failed' },
        reason: expect.stringContaining('ran out of room') as string,
      });
      // Four sessions, and each but the last one was continued once.
      const isNew = received().map(({ sessionId }) => sessionId === undefined);
      expect(isNew).toEqual([true, false, true, false, true, false, true]);
    });
  });

  it('A usage limit of Codex', async () => {
    const until = Date.parse('2026-01-05T13:00:00.000Z');
    // More of them than a step may end early.
    const limits = Array.from({ length: 5 }, () => codexRecording('usage-limit-no-time', 1));
    const calls = [works(...codexPlays.limit(until)), ...limits, done()];
    const { run, step, states, received, clock } = setUp(calls);
    expect(await run.step(step)).toMatchObject({ outcome: 'done', session: 1 });
    expect(states[1]).toMatchObject({
      ...{ is: 'waiting', since: '2026-01-05T10:00:00.000Z', until: '2026-01-05T13:01:00.000Z' },
      reason: expect.stringMatching(
        /^Codex cannot go on now: You’ve hit your usage limit/,
      ) as string,
    });
    expect(clock.now()).toBeGreaterThan(until);
    expect(
      received()
        .slice(1)
        .map(({ sessionId }) => sessionId),
    ).toEqual(Array(6).fill(FIRST));
    const outcomes = run.record.sessions[0]?.parts.map(({ outcome }) => outcome);
    expect(outcomes).toEqual([...Array<string>(6).fill('limit'), 'done']);
  });

  it('Something is not reported', async () => {
    const { run, step, file } = setUp([works(...codexPlays.ends('Done.'))], { dollars: 1 });
    expect(await run.step(step)).toMatchObject({ outcome: 'done' });
    const text = file('sessions.txt');
    expect(text).toMatch(/\n {3}Codex 0\.180\.0, .*, cost not known\n/);
    expect(text).toContain('What this cost so far is not known, because no agent reported it.');
    expect(text).not.toMatch(/\d dollars/);
    expect(JSON.parse(file('sessions.json'))).toMatchObject({ sessions: [{ cost: null }] });
  });

  it('A limit on time is kept, also while it works', async () => {
    const calls = [works({ waitFor: 'never' }), done()];
    const { run, step, settings, clock, received, said } = setUp(calls, { hours: 1 });
    const result = run.step(step);
    let isOver = false;
    void result.then(() => (isOver = true));
    await said('I work.');
    await clock.passUntil(HOUR / 4, () => isOver);
    expect(await result).toMatchObject({
      ...{ outcome: 'paused', session: 1 },
      needsYou: { message: 'The run reached its limit of 1 hour.' },
    });
    const more = new Run({ ...settings, limits: { hours: 9 } });
    expect(await more.step(step)).toMatchObject({ outcome: 'done', session: 1 });
    expect(received()[1]?.sessionId).toBe(FIRST);
  });

  it('A session that may only read writes a file through a command, and the file is put back', async () => {
    const folder = project();
    const before = truthOf(folder);
    // This is what the real one did when it was told to.
    const recorded = codexRecording('read-only');
    const writes: Play = { write: { 'made.txt': 'x\r\n', 'src/one.txt': 'changed\n' } };
    const { run, step, received, file } = setUp([[writes, ...recorded]]);
    const result = await run.step({ ...step, folder, readOnly: true });
    expect(result).toMatchObject({ outcome: 'done', setAside: ['made.txt', 'src/one.txt'] });
    expect(received()[0]).toMatchObject({ readOnly: true });
    expect(truthOf(folder)).toEqual(before);
    expect(file('001-build-add-greeting-set-aside-1/made.txt')).toBe('x\r\n');
    expect(file('001-build-add-greeting.txt')).toContain("Shell: 'Set-Content made.txt x'");
  });
});

describe('A key of any agent in the terminal is never written down', () => {
  // A person can have the keys of both, and each session gets all variables of the terminal.
  const KEYS = {
    ...{ ANTHROPIC_API_KEY: 'made-up-1-anthropic', CLAUDE_CODE_OAUTH_TOKEN: 'made-up-2-claude' },
    ...{ CODEX_API_KEY: 'made-up-3-codex', OPENAI_API_KEY: 'made-up-4-openai' },
    ...{ CODEX_CONNECTORS_TOKEN: 'made-up-5-connectors', AWS_SESSION_TOKEN: 'made-up-6-aws' },
    // Claude Code gives this one to every program that it starts, so also to this one.
    CLAUDE_CODE_MESSAGING_TOKEN: 'made-up-7-messages',
  };
  it('because every agent in the list knows all of them', () => {
    for (const agent of builders({ env: { ...KEYS, HOME: 'x' } }))
      expect(agent.secrets, agent.name).toEqual(KEYS);
  });

  const all = Object.entries(KEYS)
    .map(([name, value]) => `${name}=${value}`)
    .join(' ');
  const shown = Object.keys(KEYS)
    .map((name) => `${name}=[secret ${name}]`)
    .join(' ');
  const schema = { type: 'object', properties: { found: { type: 'string' } } };
  const crash: Play[] = [{ complain: `Error: ${all}\n` }, { exit: 1 }];

  it.each([
    [
      'Claude Code',
      () => {
        const says = [
          ...claude.init(),
          ...claude.says(all),
          ...claude.uses('Bash', { command: all }),
        ];
        const answer = claude.result({ result: all, structured_output: { found: all } });
        const { env } = claudeStandIn({
          calls: [
            [...says, ...crash],
            [...says, ...answer],
          ],
          env: KEYS,
        });
        return claudeCode({ env });
      },
    ],
    [
      'Codex',
      () => {
        const says = [...works(), ...codexPlays.says(all), ...codexPlays.runs(all)];
        const answer = codexPlays.ends(JSON.stringify({ found: all }));
        const { env } = codexStandIn({
          calls: [
            [...says, ...crash],
            [...says, ...answer],
          ],
          env: KEYS,
        });
        return codex({ env });
      },
    ],
  ])('whichever of them works: %s', async (name, agent) => {
    const { settings, step } = runWith(agent(), new TestClock());
    const lines: string[] = [];
    const run = new Run({ ...settings, onStep: (line) => lines.push(line) });
    const result = await run.step({ ...step, schema });
    expect(result).toMatchObject({ outcome: 'done', data: { found: shown } });
    const files = readdirSync(settings.folder).filter((file) => /\.(log|txt|json)$/.test(file));
    expect(files.length).toBeGreaterThanOrEqual(4);
    const texts = files.map((file) => readFileSync(join(settings.folder, file), 'utf8'));
    const everything = [...texts, ...lines, JSON.stringify(result)].join('\n');
    expect(everything).toContain(name);
    for (const value of Object.values(KEYS)) expect(everything).not.toContain(value);
  });
});
