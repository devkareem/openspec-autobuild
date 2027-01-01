import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { claude, claudeStandIn, recording } from '../../test/claude-code.js';
import { TestClock } from '../../test/clock.js';
import { asAfterACrash, commitAll, newFolder, put, root } from '../../test/helpers.js';
import { acting, needsOf } from '../../test/reviewer.js';
import {
  receivedIn,
  scriptedAdapter,
  writeScript,
  type ScriptedCall,
  type ScriptedStep,
} from '../../test/scripted-agent/index.js';
import { spokeAs, stillRunning } from '../../test/running.js';
import { give, waitFor } from '../../test/scripted-agent/play.js';
import { createAgent } from './adapter.js';
import { claudeCode } from './claude-code.js';
import { HOUR, MINUTE } from './clock.js';
import type { Agent } from './contract.js';
import { Records } from './records.js';
import { Run, type RunSettings, type State, stateAsText } from './index.js';
import { Store } from './store.js';

const done = (cost = 1): ScriptedStep => ({ end: { text: 'Done.', cost } });
const crash: ScriptedStep[] = [{ complain: 'Error: it broke\n' }, { exit: 1 }];
const limit = (until?: number): ScriptedStep => ({
  end: { failure: 'limit', reason: 'The limit is reached.', ...(until ? { until } : {}) },
});

/** A run with the scripted agent and a clock that the test controls. */
function setUp(calls: ScriptedCall[], settings: Partial<RunSettings> = {}, agent?: Agent) {
  const script = newFolder('script');
  writeScript(script, calls);
  const clock = new TestClock();
  const states: State[] = [];
  const all: RunSettings = {
    agent: agent ?? createAgent(scriptedAdapter(script)),
    folder: join(newFolder('run'), 'sessions'),
    clock,
    onState: (state) => states.push(state),
    ...settings,
  };
  const step = { purpose: 'build add-greeting', prompt: 'Build it.', folder: newFolder() };
  return {
    ...{ script, clock, states, step, settings: all, run: new Run(all) },
    received: () => receivedIn(script),
    kinds: () => states.map(({ is }) => is),
    file: (name: string) => readFileSync(join(all.folder, name), 'utf8'),
  };
}

/** Time passes in large steps here, because each one waits for a real look at all programs. */
const HALF = HOUR / 2;

const LOOK_FIRST = 'Look at the state of the work first';

describe('A usage limit is waited out', () => {
  it('Limit in the middle of the work', async () => {
    const start = Date.parse('2026-01-05T10:00:00.000Z');
    const until = start + 3 * HOUR;
    const { run, step, states, received, clock } = setUp([
      [{ say: 'I work.' }, limit(until)],
      [done()],
    ]);
    expect(await run.step(step)).toMatchObject({ outcome: 'done', text: 'Done.', session: 1 });
    expect(states).toMatchObject([
      { is: 'working', since: '2026-01-05T10:00:00.000Z' },
      {
        ...{ is: 'waiting', since: '2026-01-05T10:00:00.000Z', until: '2026-01-05T13:01:00.000Z' },
        reason: 'Scripted agent cannot go on now: The limit is reached.',
      },
      { is: 'working', since: '2026-01-05T13:01:00.000Z' },
      { is: 'resting' },
    ]);
    expect(stateAsText(states[1] ?? { is: 'resting' })).toMatch(
      /^Waiting since 2026-01-0\d \d\d:00: .*The limit is reached\. It tries again at .* It goes on by itself\.$/,
    );
    expect(clock.now()).toBe(until + MINUTE);
    expect(received()[1]).toMatchObject({ sessionId: 'session-1' });
    expect(received()[1]?.prompt).toContain('Build it.');
  });

  it('and every sentence for the person ends, whatever the agent said', async () => {
    const reason = "You've hit your session limit · resets 3:45pm";
    const end = (failure: 'limit' | 'no money' | 'refused') => ({ end: { failure, reason } });
    const waits: ScriptedCall = [{ waits: 'it is busy.' }, end('limit')];
    const calls = [waits, [end('no money')], [end('refused')], [done()]];
    const { run, step, states, file } = setUp(calls);
    const results = [await run.step(step), await run.step(step)];
    const texts = [
      ...states.map(stateAsText),
      ...results.map((result) => (result.outcome === 'paused' ? result.needsYou.message : '')),
      file('001-build-add-greeting.txt'),
    ].join('\n');
    expect(texts).toMatch(/resets 3:45pm\. It tries again at .* It goes on by itself\./);
    expect(texts).toContain('because it is busy. It goes on by itself.');
    expect(texts).toContain('It waits, because it is busy.\n');
    expect(texts.match(/(to pay with|let the run in): .*resets 3:45pm\.$/gm)?.length).toBe(4);
    expect(texts).not.toMatch(/\.\.|3:45pm It/);
  });

  it('does not count as a failure, and it tries again more and more slowly', async () => {
    const calls = Array.from({ length: 9 }, () => [limit()]);
    const { run, step, states, received } = setUp([[{ say: 'x' }, limit()], ...calls, [done()]]);
    expect((await run.step(step)).outcome).toBe('done');
    expect(received()).toHaveLength(11);
    const waits = states.flatMap((state) => (state.is === 'waiting' ? [state] : []));
    // They all belong to the same limit.
    expect(new Set(waits.map(({ since }) => since)).size).toBe(1);
    const times = waits.map(({ until = '' }) => Date.parse(until) / MINUTE);
    const gaps = times.slice(1).map((time, i) => time - (times[i] ?? 0));
    expect(gaps).toEqual([2, 5, 10, 20, 30, 30, 30, 30, 30]);
  });

  it('pauses after 26 hours, and goes on with the same session later', async () => {
    const from = Date.parse('2026-01-05T10:00:00.000Z');
    // The agent names a time that is too far away. After the longest wait it tries once more.
    const far = limit(from + 100 * HOUR);
    const { run, step, clock, states, received, settings } = setUp([[far], [far], [done()]]);
    const result = await run.step(step);
    expect(result).toMatchObject({ outcome: 'paused' });
    expect(clock.now() - from).toBe(26 * HOUR);
    expect(stateAsText(states.at(-1) ?? { is: 'resting' })).toMatch(
      /^Paused since .*\nNeeds you:\n {2}- Scripted agent could not go on for 26 hours: The limit is reached\.\n {4}Next: /,
    );
    expect(received()).toHaveLength(2);
    expect(await new Run(settings).step(step)).toMatchObject({ outcome: 'done', session: 1 });
    expect(received().at(-1)?.sessionId).toBe('session-1');
  });

  it('begins anew when the session worked in between', async () => {
    const start = Date.parse('2026-01-05T10:00:00.000Z');
    const calls = [20, 40, 60].map((hours) => [{ say: 'x' }, limit(start + hours * HOUR)]);
    const { run, step } = setUp([...calls, [done()]]);
    expect((await run.step(step)).outcome).toBe('done');
  });

  it('The limit is a used-up budget', async () => {
    const end = { failure: 'no money' as const, reason: 'No credit.', next: 'Add money.' };
    const { run, step, states, received, file, settings } = setUp([[{ end }], [done()]]);
    const needsYou = {
      message: 'Scripted agent has nothing left to pay with: No credit.',
      next: 'Add money. Then start the run again. It goes on where it stopped.',
    };
    expect(await run.step(step)).toMatchObject({ outcome: 'paused', needsYou });
    expect(states.at(-1)).toMatchObject({ is: 'paused', needsYou });
    expect(file('sessions.txt')).toContain(
      `Needs you:\n  - ${needsYou.message}\n    Next: Add money.`,
    );
    expect(received()).toHaveLength(1);
    expect(await new Run(settings).step(step)).toMatchObject({ outcome: 'done', session: 1 });
    expect(received()[1]?.sessionId).toBe('session-1');
  });

  it('also when the service does not let the run in any more', async () => {
    const end = { failure: 'refused' as const, reason: 'Not signed in.', next: 'Sign in with: x' };
    const { run, step, received } = setUp([[{ end }], [done()]]);
    expect(await run.step(step)).toMatchObject({
      outcome: 'paused',
      needsYou: {
        message: 'The service of Scripted agent does not let the run in: Not signed in.',
        next: 'Sign in with: x. Then start the run again. It goes on where it stopped.',
      },
    });
    expect((await run.step(step)).outcome).toBe('done');
    expect(received()).toHaveLength(2);
  });
});

describe('A broken session is continued', () => {
  it('Crash', async () => {
    const { run, step, received, file } = setUp([[{ say: 'I work.' }, ...crash], [done()]]);
    expect(await run.step(step)).toMatchObject({ outcome: 'done', session: 1 });
    expect(received()[1]).toMatchObject({ sessionId: 'session-1' });
    expect(received()[1]?.prompt).toContain(LOOK_FIRST);
    expect(received()[1]?.prompt).toContain('Build it.');
    expect(file('sessions.txt')).toMatch(
      /Ended early at .*: It ended with code 1: Error: it broke/,
    );
  });

  it('Crash, and a program of the agent is still running', async () => {
    const { run, step, script, file, received } = setUp([
      [{ say: 'I start a server.' }, { start: 'server' }, ...crash],
      [{ waitFor: 'the second one may end' }, done()],
    ]);
    const result = run.step(step);
    await waitFor(script, 'agent 2 runs');
    // Nothing of the first one works beside the second one.
    expect(await stillRunning(script, 'server')).toBe(false);
    give(script, 'the second one may end');
    expect(await result).toMatchObject({ outcome: 'done', session: 1 });
    expect(received()).toHaveLength(2);
    const { pid } = await spokeAs(script, 'server');
    expect(run.record.sessions[0]?.parts[0]?.left?.join()).toContain(`(${pid})`);
    expect(file('sessions.txt')).toMatch(
      new RegExp(`It left these programs running, and they were stopped: .*\\(${pid}\\)`),
    );
    expect(file('001-build-add-greeting.txt')).toMatch(
      new RegExp(`--- It left these programs running, and they were stopped: .*\\(${pid}\\)`),
    );
  });

  it('Nobody can tell if everything of the session has ended', async () => {
    const { settings, step, received } = setUp([[done()]]);
    const project = newFolder();
    put(join(project, 'a.txt'), 'as it was\n');
    commitAll(project);
    // Its programs can still write, so nobody may say yet that nothing has changed.
    const agent = acting((folder) => {
      put(join(folder, 'a.txt'), 'changed\n');
    });
    const uncertain: Agent = {
      ...agent,
      start: (task) => {
        const session = agent.start(task);
        const unsure = 'These programs could not be stopped: x (7)';
        return { ...session, result: session.result.then((result) => ({ ...result, unsure })) };
      },
    };
    const review = { ...step, purpose: 'review', folder: project, readOnly: true };
    const run = new Run({ ...settings, agent: uncertain });
    const { message, next } = needsOf(await run.step(review), settings.folder);
    expect(message).toContain('could not be stopped: x (7)');
    expect(next).toContain('again');
    const store = new Store(settings.folder);
    await store.open();
    expect(store.read('traces')).toEqual({ system: '', mark: '', programs: [] });
    store.close();
    expect(readFileSync(join(project, 'a.txt'), 'utf8')).toBe('changed\n');

    // The next start makes sure that nothing is left, and compares then.
    expect(await new Run(settings).step(step)).toMatchObject({ outcome: 'done', setAside: [] });
    expect(readFileSync(join(project, 'a.txt'), 'utf8')).toBe('as it was\n');
    const [first] = new Run(settings).record.sessions;
    expect(first?.setAside).toMatchObject([{ what: ['a.txt'] }]);
    expect(received()).toHaveLength(1);
  });

  it.skipIf(process.platform !== 'win32')(
    'No session starts where the programs of the computer cannot be listed',
    () => {
      const [folder, project] = [newFolder('run'), newFolder()];
      const module = pathToFileURL(join(root, 'dist/agent-sessions/index.js')).href;
      // As when the rules of a company do not allow PowerShell.
      const code = `
        const real = process.env.SystemRoot;
        process.env.SystemRoot = ${JSON.stringify(newFolder('no Windows'))};
        const { Run } = await import(${JSON.stringify(module)});
        process.env.SystemRoot = real;
        const agent = { name: 'x', secrets: {}, start: () => { console.log('started'); } };
        const run = new Run({ agent, folder: ${JSON.stringify(folder)} });
        const step = { purpose: 'x', prompt: 'x', folder: ${JSON.stringify(project)} };
        const { needsYou } = await run.step(step);
        console.log(needsYou.message + ' | ' + needsYou.next);`;
      const args = ['--input-type=module', '-e', code];
      const out = execFileSync(process.execPath, args, { encoding: 'utf8' });
      expect(out).toMatch(/^The programs of this computer cannot be listed.*PowerShell/);
      expect(readFileSync(join(folder, 'sessions.txt'), 'utf8')).toMatch(/^Paused .*\nNeeds you:/);
      expect(out).not.toContain('started');
    },
  );

  it('The folder of the run cannot be used, or the session does not exist', async () => {
    const { settings, step, received, run } = setUp([[done()]]);
    const file = join(newFolder(), 'file');
    writeFileSync(file, '');
    expect(() => new Run({ ...settings, folder: file })).toThrow(
      expect.objectContaining({ name: 'Problem', next: 'Choose another folder for the run.' }),
    );
    const result = await run.step({ ...step, session: 99 });
    expect(needsOf(result, settings.folder).message).toBe(
      'This run has no session with the number 99, so it cannot go on with this step.',
    );
    expect(received()).toEqual([]);
  });

  it('Something goes wrong that nobody expected', async () => {
    const { settings, step, script } = setUp([[done()]]);
    const agent = createAgent(scriptedAdapter(script));
    const broken: Agent = {
      ...agent,
      start: () => {
        throw new TypeError('made-up-key is not a function');
      },
    };
    const run = new Run({ ...settings, agent: broken, secrets: { KEY: 'made-up-key' } });
    const { message } = needsOf(await run.step(step), settings.folder);
    expect(message).toContain('nobody expected: [secret KEY] is not a function');
    // It does not blame the session, nor say that the program has ended.
    expect(run.record.sessions[0]).toMatchObject({
      costIsIncomplete: true,
      parts: [
        { outcome: 'other', reason: expect.stringMatching(/^Something else went/) as string },
      ],
    });
    // The run is free again.
    expect(await new Run(settings).step(step)).toMatchObject({ outcome: 'done' });
  });

  it('The folder of the project is gone', async () => {
    const { run, step, received, settings } = setUp([[done()]]);
    const folder = join(step.folder, 'gone');
    const { message } = needsOf(await run.step({ ...step, folder }), settings.folder);
    expect(message).toBe(`The folder ${folder} is not there, so nobody can work in it.`);
    expect(received()).toEqual([]);
  });

  it('The session is gone', async () => {
    const { run, step, received } = setUp([[{ forget: true }, ...crash], [], [done()]]);
    expect(await run.step(step)).toMatchObject({ outcome: 'done', session: 2 });
    const [, lost, anew] = received();
    expect(lost?.sessionId).toBe('session-1');
    expect(anew?.sessionId).toBeUndefined();
    expect(anew?.prompt).toMatch(/^Build it\.\n\nAnother session has already begun this work/);
    expect(anew?.prompt).toContain(LOOK_FIRST);
    expect(run.record.sessions).toHaveLength(2);
  });

  it('fails after four early ends in a row, with the last reason', async () => {
    const last: ScriptedStep[] = [{ complain: 'Error: the last one\n' }, { exit: 1 }];
    const { run, step, received, clock, kinds } = setUp([
      crash,
      crash,
      [limit()],
      crash,
      last,
      [done()],
    ]);
    const from = clock.now();
    expect(await run.step(step)).toEqual({
      ...{ outcome: 'failed', reason: 'It ended with code 1: Error: the last one' },
      ...{ session: 1, setAside: [], stays: [] },
    });
    // The limit in between is no early end. It also gives a short trouble some time to pass.
    expect(received()).toHaveLength(5);
    expect(clock.now() - from).toBe(10_000 + MINUTE + MINUTE + 5 * MINUTE);
    expect(kinds().at(-1)).toBe('resting');
  });

  it('also when each new session is lost again', async () => {
    const lost: ScriptedCall = [{ forget: true }, ...crash];
    const { run, step, received } = setUp([lost, [], lost, [], lost, [], lost, [done()]]);
    expect((await run.step(step)).outcome).toBe('failed');
    expect(received()).toHaveLength(7);
  });

  it('while an earlier session can also do the next step', async () => {
    const { run, step, received } = setUp([[done()], [done(2)]]);
    const { session } = await run.step(step);
    const repair = {
      ...step,
      purpose: 'repair add-greeting',
      prompt: 'Repair it.',
      session: session ?? 0,
    };
    expect(await run.step(repair)).toMatchObject({ outcome: 'done', session: 1 });
    expect(received()[1]).toMatchObject({ sessionId: 'session-1', prompt: 'Repair it.' });
    expect(run.record.sessions[0]?.parts.map(({ purpose }) => purpose)).toEqual([
      'build add-greeting',
      'repair add-greeting',
    ]);
  });

  it('and only the step that broke goes on, not one that the session had finished before', async () => {
    const end: ScriptedStep = { end: { failure: 'no money', reason: 'No credit.' } };
    const { run, step, received } = setUp([[done()], [end], [done()], [done()]]);
    await run.step(step);
    const repair = { ...step, purpose: 'repair', prompt: 'Repair it.' };
    expect((await run.step({ ...repair, session: 1 })).outcome).toBe('paused');
    expect(await run.step(step)).toMatchObject({ outcome: 'done', session: 2 });
    expect(received()[2]?.prompt).toBe('Build it.');
    expect(await run.step(repair)).toMatchObject({ outcome: 'done', session: 1 });
    expect(received()[3]).toMatchObject({ sessionId: 'session-1' });
  });
});

describe('Every session is recorded', () => {
  it('Reading what happened', async () => {
    const { run, step, file, settings } = setUp([
      [
        { say: 'I look.' },
        { use: 'Shell', about: 'echo hello' },
        { complain: 'careful\n' },
        done(0.52),
      ],
      [{ say: 'I review.' }, done(1.5)],
    ]);
    await run.step(step);
    await run.step({ ...step, purpose: 'review add-greeting: 計画 & more' });
    const text = file('sessions.txt');
    expect(text).toMatch(/^No session is running\.\nThe agents reported 2\.02 dollars so far\./);
    expect(text).toMatch(
      /\n1\. build add-greeting\n {3}Scripted agent 1\.0\.0, 2026-01-0\d \d\d:\d\d to 2026-01-0\d \d\d:\d\d, 0\.52 dollars reported\n {3}Full log: 001-build-add-greeting\.log\n {3}Each step: 001-build-add-greeting\.txt\n/,
    );
    expect(text).toContain('\n2. review add-greeting: 計画 & more\n');
    const log = file('001-build-add-greeting.log').trimEnd().split('\n').sort();
    expect(log).toEqual(
      [
        ...['{"session":"session-1"}', '{"say":"I look."}', '{"use":"Shell","about":"echo hello"}'],
        ...['errors: careful', '{"end":{"text":"Done.","cost":0.52}}'],
      ].sort(),
    );
    expect(file('001-build-add-greeting.txt').replace(/^\S+/gm, '')).toBe(
      `  --- 2026-01-05: started for: build add-greeting
  I look.
  Shell: echo hello
  --- It is done.
`,
    );
    // Other programs get the same.
    expect(JSON.parse(file('sessions.json'))).toMatchObject({
      ...{ version: 1, state: { is: 'resting' } },
      sessions: [
        {
          number: 1,
          cost: 0.52,
          id: 'session-1',
          logs: ['001-build-add-greeting.log'],
        },
        { number: 2, logs: ['002-review-add-greeting-more.log'] },
      ],
    });
    expect(new Run(settings).cost).toBeCloseTo(2.02);
  });

  it('A key in the output', async () => {
    const KEY = 'made up & "quoted" key/1';
    const [half, rest] = [JSON.stringify(KEY).slice(1, 12), JSON.stringify(KEY).slice(12, -1)];
    const lines: string[] = [];
    const { run, step, file, received, states } = setUp(
      [
        [
          { print: `{"say":"The key is ${half}` },
          { pause: 100 },
          { print: `${rest}, and that is all."}\n` },
          { use: 'Shell', about: `echo ${KEY}` },
          { complain: KEY.slice(0, 7) },
          { pause: 100 },
          { complain: `${KEY.slice(7)}\n` },
          { end: { failure: 'limit', reason: `Bad key ${KEY}` } },
        ],
        [{ end: { text: `I saw ${KEY}`, data: { [KEY]: [KEY] }, cost: 1 } }],
      ],
      { secrets: { DB_KEY: KEY }, onStep: (line) => lines.push(line) },
    );
    const asked = { ...step, purpose: `use ${KEY}`, prompt: `Never print ${KEY}.` };
    const result = await run.step(asked);
    expect(result).toMatchObject({
      text: 'I saw [secret DB_KEY]',
      data: { '[secret DB_KEY]': ['[secret DB_KEY]'] },
    });
    expect(received()[0]?.prompt).toBe('Never print [secret DB_KEY].');
    expect(lines).toContain('The key is [secret DB_KEY], and that is all.');
    const names = [
      'sessions.json',
      'sessions.txt',
      ...['log', 'txt'].map((end) => `001-use-secret-db-key.${end}`),
    ];
    const all = [...names.map(file), JSON.stringify(states), lines.join('\n')];
    for (const text of all) {
      expect(text).toContain('[secret DB_KEY]');
      expect(text).not.toMatch(/quoted|made up/);
    }
    expect(file('001-use-secret-db-key.log')).toContain('errors: [secret DB_KEY]\n');
  });

  it('also in the name of a program that was left', async () => {
    const agent = createAgent(scriptedAdapter(newFolder('script')));
    const left = ['made-up-key.exe (7)'];
    const session = {
      ...{ id: 'x', traces: { system: '', mark: '', programs: [] } },
      result: Promise.resolve({ ok: true as const, text: '', data: undefined, cost: 1, left }),
      look: () => Promise.resolve(),
      stop: () => Promise.resolve(),
    };
    const { run, step, file } = setUp(
      [],
      { secrets: { KEY: 'made-up-key' } },
      { ...agent, start: () => session },
    );
    await run.step(step);
    for (const name of ['sessions.json', 'sessions.txt', '001-build-add-greeting.txt']) {
      expect(file(name)).toContain('[secret KEY].exe (7)');
      expect(file(name)).not.toContain('made-up-key');
    }
  });

  it('that is longer than a readable line is not shown in half', async () => {
    const say = `${'x'.repeat(150)} made-up-key-with-many-signs`;
    const { run, step, file } = setUp([[{ say }, done()]], {
      secrets: { KEY: 'made-up-key-with-many-signs' },
    });
    await run.step(step);
    expect(file('001-build-add-greeting.txt')).toContain('xxx [secret');
    expect(file('001-build-add-greeting.txt')).not.toContain('made');
  });

  it('that belongs to Claude Code itself is replaced too', async () => {
    const env = { ANTHROPIC_API_KEY: 'made-up-key', CLAUDE_CODE_OAUTH_TOKEN: 'made-up-token' };
    const says = claude.says('I see made-up-key and made-up-token.');
    const stand = claudeStandIn({ calls: [[...says, ...claude.result()]], env });
    const { run, step, file } = setUp([], {}, claudeCode({ env: stand.env }));
    await run.step(step);
    const line = 'I see [secret ANTHROPIC_API_KEY] and [secret CLAUDE_CODE_OAUTH_TOKEN].';
    for (const end of ['log', 'txt']) {
      expect(file(`001-build-add-greeting.${end}`)).toContain(line);
      expect(file(`001-build-add-greeting.${end}`)).not.toMatch(/made-up-(key|token)/);
    }
  });

  it('where a very long error is only kept in part', async () => {
    const KEY = 'made-up-key-with-ENDOFKEY';
    // However the text is cut, no cut may go through the secret and leave a half that nobody finds.
    // Cuts from the beginning and from the end, each in the middle of the secret.
    const places = [
      [10, 3990],
      [480, 4000],
      [10, 63_990],
      [3985, 600],
    ] as const;
    const calls = places.map(([before, after]) => {
      const line = `Error: ${'x'.repeat(before)} ${KEY} ${'z'.repeat(after)}`;
      return [{ complain: `${line}\n` }, { exit: 1 }];
    });
    const { run, step, file } = setUp(calls, { secrets: { KEY } });
    const result = await run.step(step);
    expect(result).toMatchObject({ outcome: 'failed' });
    const texts = ['json', 'txt'].map((end) => file(`sessions.${end}`));
    for (const end of ['log', 'txt']) texts.push(file(`001-build-add-greeting.${end}`));
    for (const text of [...texts, JSON.stringify(result)])
      expect(text).not.toMatch(/made-up-key|ENDOFKEY/);
    expect(run.record.sessions[0]?.parts.map(({ reason = '' }) => reason.length)).toEqual(
      calls.map(() => 500),
    );
  });

  it('while the run still finds everything again, whatever the secrets are', async () => {
    // Words and numbers that the record itself is made of, and an ordinary password of a database.
    const words =
      'session sessions version state is purpose build done other working paused 1 2026 must severity';
    const secrets = Object.fromEntries(
      [...words.split(' '), 'postgres'].map((word, i) => [`SECRET_${i}`, word]),
    );
    const { step, settings, received, file } = setUp([
      [{ say: 'I use postgres.' }, { end: { failure: 'no money', reason: 'No credit.' } }],
      [{ end: { text: 'Done.', cost: 1, data: { severity: 'must', line: 1, text: 'must 1' } } }],
    ]);
    const schema = { properties: { severity: { enum: ['must'] }, line: {}, text: {} } };
    const asked = { ...step, purpose: 'build add-postgres-store', schema };
    expect(await new Run({ ...settings, secrets }).step(asked)).toMatchObject({
      outcome: 'paused',
    });
    const again = new Run({ ...settings, secrets });
    expect(await again.step(asked)).toMatchObject({
      ...{ outcome: 'done', session: 1 },
      // What the program asked for stays readable for it, and only the free text is cleaned.
      data: { severity: 'must', line: 1, text: expect.not.stringContaining('must') as string },
    });
    expect(received()[1]).toMatchObject({ sessionId: 'session-1' });
    expect(received()[1]?.prompt).toContain('interrupted before it was finished');
    expect(again.cost).toBe(1);
    expect(file('sessions.json')).not.toContain('postgres');
    expect(file('sessions.txt')).not.toContain('postgres');
  });

  it('also when a value became a secret only after the first try', async () => {
    const { step, settings, received } = setUp([
      [{ end: { failure: 'no money', reason: 'No credit.' } }],
      [done()],
    ]);
    const asked = { ...step, purpose: 'build add-postgres-store' };
    await new Run(settings).step(asked);
    const run = new Run({ ...settings, secrets: { DB_PASSWORD: 'postgres' } });
    expect(await run.step(asked)).toMatchObject({ outcome: 'done', session: 1 });
    expect(received()[1]).toMatchObject({ sessionId: 'session-1' });
  });

  it('and nobody goes on when it is broken, gone, or from another version', async () => {
    const { run, settings, step, received, file } = setUp([[done()], [done()], [done()]]);
    await run.step({ ...step, purpose: 'one' });
    // Another program goes on with the run, and the first one knows nothing of that.
    await new Run(settings).step({ ...step, purpose: 'two' });
    const place = join(settings.folder, 'run.db');
    const whole = readFileSync(place);
    const readable = file('sessions.txt');
    const next = { ...step, purpose: 'three' };
    const wrong: [Buffer | undefined, RegExp][] = [
      [Buffer.from('something else'.repeat(100)), /cannot be read/],
      [whole.subarray(0, 5000), /cannot be read|is not there any more/],
      [Buffer.alloc(0), /is not there any more/],
      [undefined, /is not there any more/],
    ];
    for (const [content, why] of wrong) {
      if (content === undefined) rmSync(place);
      else writeFileSync(place, content);
      await expect(run.step(next)).rejects.toMatchObject({
        name: 'Problem',
        message: expect.stringMatching(why) as string,
        next: expect.stringContaining('Put back the file from a backup') as string,
      });
      expect(file('sessions.txt')).toBe(readable);
    }
    expect(received()).toHaveLength(2);
    // The advice helps, and nothing is lost.
    writeFileSync(place, whole);
    expect(await run.step(next)).toMatchObject({ outcome: 'done', session: 3 });
    expect(run.cost).toBe(3);
    const store = new Store(settings.folder);
    await store.open();
    store.write('record', { ...run.record, version: 2 });
    store.close();
    await expect(run.step(next)).rejects.toThrow('another version of this program');
  });
});

describe('What is finished is not lost', () => {
  it('when the program ends right after the session, nobody pays for the same work again', async () => {
    const data = { word: 'must', text: 'made-up-key' };
    const { run, step, settings, received } = setUp([
      [{ end: { text: 'I saw made-up-key.', cost: 1, data } }],
      [done()],
    ]);
    // eslint-disable-next-line @typescript-eslint/unbound-method -- It is called with its object below.
    const real = Records.prototype.save;
    let left = '';
    const spy = vi.spyOn(Records.prototype, 'save').mockImplementation(function (this: Records) {
      real.call(this);
      if (this.folder !== settings.folder || left) return;
      if (JSON.stringify(this.record).includes('"answer"')) left = asAfterACrash(settings.folder);
    });
    const schema = { properties: { word: { enum: ['must'] }, text: {} } };
    const asked = { ...step, schema };
    expect(await run.step(asked)).toMatchObject({ outcome: 'done', data });
    spy.mockRestore();
    // Now somebody has got it, so it is not kept any longer.
    expect(readFileSync(join(settings.folder, 'sessions.json'), 'utf8')).not.toContain('"answer"');

    // The next start knows it, also when a value became a secret since then, and when no money is left.
    const secrets = { KEY: 'made-up-key', WORD: 'must' };
    const next = new Run({ ...settings, folder: left, secrets, limits: { dollars: 1 } });
    expect(await next.step(asked)).toEqual({
      ...{ outcome: 'done', session: 1, text: 'I saw [secret KEY].', setAside: [], stays: [] },
      data: { word: 'must', text: '[secret KEY]' },
    });
    expect(received()).toHaveLength(1);
    // Whoever asks once more wants it anew.
    const again = new Run({ ...settings, folder: left });
    expect(await again.step(step)).toMatchObject({ outcome: 'done', session: 2, text: 'Done.' });
  });
});

describe('Limits on time and money are kept', () => {
  it('A continued session', async () => {
    const early = (cost: number): ScriptedCall => [
      { end: { failure: 'other', reason: 'It broke.', cost } },
    ];
    // After a crash, an agent can report nothing or zero. What it had reported before still counts.
    const { run, step } = setUp([early(1), early(2.5), early(0), [done(4)], [done(0.5)]]);
    expect(await run.step(step)).toMatchObject({ outcome: 'done', session: 1 });
    expect(run.cost).toBe(4);
    await run.step({ ...step, purpose: 'review' });
    expect(run.cost).toBe(4.5);
  });

  it('A continued session of Claude Code, as it was recorded', async () => {
    const calls = [recording('first'), recording('second'), recording('third')];
    const stand = claudeStandIn({ calls });
    const { run, step } = setUp([], {}, claudeCode({ env: stand.env }));
    const { session = 0 } = await run.step(step);
    expect(run.cost).toBe(0.00766103);
    await run.step({ ...step, purpose: 'second', session });
    await run.step({ ...step, purpose: 'third', session });
    expect(stand.received().map(({ sessionId }) => sessionId)).toEqual([
      undefined,
      ...Array<string | undefined>(2).fill(run.record.sessions[0]?.id),
    ]);
    // The last number, and not the 0.03242496 that all three make together.
    expect(run.cost).toBe(0.01628963);
  });

  it('The money limit is reached', async () => {
    const calls: ScriptedCall[] = [
      [done(0.75)],
      [{ end: { failure: 'other', reason: 'It broke.', cost: 0.5 } }],
      [done(0.75)],
    ];
    const setup = setUp(calls, { limits: { dollars: 1 } });
    const { run, step, received, states, settings } = setup;
    await run.step(step);
    const next = { ...step, purpose: 'review' };
    const message =
      'The run reached its limit of 1.00 dollars. The agents reported 1.25 dollars so far, which is their own estimate and not a bill.';
    const paused = {
      outcome: 'paused',
      needsYou: { message, next: expect.stringMatching(/higher limit/) as string },
    };
    expect(await run.step(next)).toMatchObject(paused);
    expect(states.at(-1)).toMatchObject({ is: 'paused' });
    expect(received()).toHaveLength(2);
    // Each session is told what is left.
    expect(received().map(({ budget }) => budget)).toEqual([1, 0.25]);
    // Nothing starts, however often somebody asks, also after a restart.
    expect(await run.step({ ...step, purpose: 'another' })).toMatchObject(paused);
    expect(await new Run(settings).step(next)).toMatchObject(paused);
    expect(received()).toHaveLength(2);

    const more = new Run({ ...settings, limits: { dollars: 5 } });
    expect(await more.step(next)).toMatchObject({ outcome: 'done', session: 2 });
    expect(more.cost).toBe(1.5);
  });

  it('The time limit is reached, also while it waits', async () => {
    const start = Date.parse('2026-01-05T10:00:00.000Z');
    const calls = [[{ say: 'x' }, limit(start + 5 * HOUR)], [done()]];
    const { run, step, clock, received, settings } = setUp(calls, { limits: { hours: 2 } });
    expect(await run.step(step)).toMatchObject({
      outcome: 'paused',
      needsYou: { message: 'The run reached its limit of 2 hours.' },
    });
    expect(clock.now()).toBe(start + 2 * HOUR);
    expect(received()).toHaveLength(1);
    // The time in which nothing ran does not count, but what was used before stays.
    clock.jump(24 * HOUR);
    expect((await new Run(settings).step(step)).outcome).toBe('paused');
    expect((await new Run({ ...settings, limits: { hours: 3 } }).step(step)).outcome).toBe('done');
    expect(received()).toHaveLength(2);
  });

  it('The time limit is one hour, and the text says it like that', async () => {
    const start = Date.parse('2026-01-05T10:00:00.000Z');
    const texts: string[] = [];
    for (const hours of [1, 1.5]) {
      const { run, step } = setUp([[limit(start + 5 * HOUR)]], { limits: { hours } });
      const result = await run.step(step);
      if (result.outcome === 'paused') texts.push(result.needsYou.message);
    }
    expect(texts).toEqual([
      'The run reached its limit of 1 hour.',
      'The run reached its limit of 1.5 hours.',
    ]);
  });

  it.each<[string, ScriptedCall]>([
    ['works', [{ say: 'I work.' }, { waitFor: 'never' }]],
    ['waits for its service by itself', [{ waits: 'it is busy' }, { waitFor: 'never' }]],
  ])('The time limit is reached while a session %s', async (_, call) => {
    const { run, step, clock, received, settings, script } = setUp([call, [done()]], {
      limits: { hours: 2 },
    });
    const result = run.step(step);
    await waitFor(script, 'agent 1 runs');
    // Half an hour before the limit, it still goes on.
    await clock.passUntil(HALF, () => run.record.worked >= 1.5 * HOUR);
    expect(run.record.state.is).not.toBe('paused');
    await clock.passUntil(HALF, () => run.record.state.is === 'paused');
    expect(await result).toMatchObject({
      outcome: 'paused',
      needsYou: { message: 'The run reached its limit of 2 hours.' },
    });
    expect(run.record.sessions[0]).toMatchObject({
      costIsIncomplete: true,
      parts: [{ reason: 'The time limit of the run was reached.' }],
    });
    expect(run.record.worked).toBeLessThanOrEqual(2.5 * HOUR);
    expect(received()).toHaveLength(1);
    // With more time, the same session goes on.
    const more = new Run({ ...settings, limits: { hours: 3 } });
    expect(await more.step(step)).toMatchObject({ outcome: 'done', session: 1 });
  });

  it('The time limit is no failure, also after three early ends', async () => {
    const calls = [crash, crash, crash, [{ say: 'I work.' }, { waitFor: 'never' }]];
    const { run, step, clock, script } = setUp(calls, { limits: { hours: 2 } });
    const result = run.step(step);
    await waitFor(script, 'agent 4 runs');
    await clock.passUntil(HALF, () => run.record.sessions[0]?.parts[3]?.ended !== undefined);
    expect(await result).toMatchObject({ outcome: 'paused' });
  });

  it('The time and the unknown cost of a session count also when the program ends during it', async () => {
    const { run, step, clock, settings, script } = setUp([
      [{ end: { failure: 'other', reason: 'It broke.', cost: 1 } }],
      [{ say: 'I work.' }, { waitFor: 'go on' }, done(2)],
    ]);
    const result = run.step(step);
    await waitFor(script, 'agent 2 runs');
    await clock.passUntil(HALF, () => run.record.worked >= 5 * HOUR);
    // What is on the disk now is all that is left when the program ends in this moment.
    const left = asAfterACrash(settings.folder);
    const later = new Run({ ...settings, folder: left });
    expect(later.record.worked).toBeGreaterThan(4.9 * HOUR);
    expect(await later.step({ ...step, purpose: 'another' })).toMatchObject({ outcome: 'failed' });
    expect(later.record.sessions[0]).toMatchObject({ cost: 1, costIsIncomplete: true });
    expect(readFileSync(join(left, 'sessions.txt'), 'utf8')).toMatch(
      /1\.00 dollars reported, and more that nobody knows[^]*Ended early at .*The program itself ended/,
    );
    const limited = new Run({ ...settings, folder: left, limits: { hours: 2 } });
    expect(await limited.step(step)).toMatchObject({ outcome: 'paused' });
    give(script, 'go on');
    await result;
  });

  it('The time of a long wait is not lost either', async () => {
    const start = Date.parse('2026-01-05T10:00:00.000Z');
    const { run, step, settings, clock } = setUp([[limit(start + 5 * HOUR)], [done()]]);
    const seen: number[] = [];
    const now = clock.now;
    clock.now = () => {
      const file = join(settings.folder, 'sessions.json');
      const text = existsSync(file) ? readFileSync(file, 'utf8') : '{"worked":0}';
      const { worked } = JSON.parse(text) as { worked: number };
      seen.push(now() - start - worked);
      return now();
    };
    await run.step(step);
    // At no time is more than a small part of it only in the memory of the program.
    expect(Math.max(...seen)).toBeLessThanOrEqual(11 * MINUTE);
  });
});

describe('The run can be paused from outside', () => {
  const needsYou = {
    message: 'The container "shop-db" stopped',
    next: 'Look at it.',
    details: ['One.'],
  };

  it('and stops the session, says why, and goes on with the same session', async () => {
    const calls: ScriptedCall[] = [
      [
        { use: 'Bash', about: 'docker compose down' },
        ...Array.from({ length: 11 }, (_, i) => ({ use: 'Read', about: `${i}.ts` })),
        { waitFor: 'nothing' },
      ],
      [done()],
    ];
    const { run, step, script, clock, states, received, file } = setUp(calls);
    const going = run.step(step);
    await spokeAs(script, 'agent 1');
    while (run.lastUses.length < 10 || !run.lastUses.at(-1)?.includes('10.ts'))
      await new Promise((resolve) => setTimeout(resolve, 20));
    expect(run.lastUses).toHaveLength(10);
    expect(run.lastUses[0]).toMatch(/^\d\d:00:00 {2}Read: 1\.ts$/);
    run.pause(needsYou);
    run.pause({ message: 'A second reason', next: '' });
    await clock.passUntil(MINUTE / 12, () => states.at(-1)?.is === 'paused');
    const expected = { ...needsYou, message: `${needsYou.message}.` };
    expect(await going).toMatchObject({ outcome: 'paused', session: 1, needsYou: expected });
    expect(states.at(-1)).toMatchObject({ is: 'paused', needsYou: expected });
    expect(await stillRunning(script, 'agent 1')).toBe(false);
    expect(file('sessions.txt')).toContain(
      'Needs you:\n  - The container "shop-db" stopped.\n    One.\n    Next: Look at it.\n',
    );

    // One command is enough to go on, and the pause is forgotten.
    expect(await run.step(step)).toMatchObject({ outcome: 'done', session: 1 });
    expect(received()[1]).toMatchObject({ sessionId: 'session-1' });
    expect(states.at(-1)).toEqual({ is: 'resting' });
  });

  it('and says more when more is known, such as that all is well again', async () => {
    const more = { ...needsYou, message: 'It is back.' };
    let tell: (value: typeof more) => void = () => undefined;
    const { run, step, states } = setUp([[done()]], {
      beside: (run) =>
        Promise.resolve(() => {
          run.pause(needsYou, new Promise((resolve) => (tell = resolve)));
          return Promise.resolve();
        }),
    });
    const going = run.step(step);
    while (states.at(-1)?.is !== 'paused') await new Promise((resolve) => setTimeout(resolve, 20));
    tell(more);
    expect(await going).toMatchObject({ outcome: 'paused', needsYou: more });
    expect(states.at(-1)).toMatchObject({ is: 'paused', needsYou: more });
  });

  it('and keeps the answer of a session that finished in the same moment', async () => {
    let isFirst = true;
    const { run, step, settings, received } = setUp([[done()]], {
      beside: (run) =>
        Promise.resolve(() => {
          if (isFirst) run.pause(needsYou);
          isFirst = false;
          return Promise.resolve();
        }),
    });
    expect(await run.step(step)).toMatchObject({ outcome: 'paused' });
    // Also for another program, after this one has ended. Nobody pays for the same work again.
    expect(await new Run(settings).step(step)).toMatchObject({ outcome: 'done', text: 'Done.' });
    expect(received()).toHaveLength(1);
  });

  it('also between two steps and while it waits, and then nothing new begins', async () => {
    const { run, step, received } = setUp([[limit()], [done()]]);
    run.pause(needsYou);
    expect(await run.step(step)).toMatchObject({ outcome: 'paused' });
    expect(received()).toHaveLength(0);
    const waiting = setUp([[limit()], [done()]], {
      onState: (state) => {
        if (state.is === 'waiting') waiting.run.pause(needsYou);
      },
    });
    expect(await waiting.run.step(waiting.step)).toMatchObject({ outcome: 'paused' });
    expect(waiting.received()).toHaveLength(1);
  });

  it('and another problem does not hide the reason', async () => {
    const { run, step } = setUp([[done()]], {
      beside: (run) => {
        run.pause(needsYou);
        return Promise.reject(new Error('The watch broke'));
      },
    });
    expect(await run.step(step)).toMatchObject({
      outcome: 'paused',
      needsYou: {
        message: 'Something went wrong that nobody expected: The watch broke.',
        details: ['The container "shop-db" stopped.'],
      },
    });
  });
});
