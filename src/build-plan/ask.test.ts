import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TestClock } from '../../test/clock.js';
import { newFolder, photograph, put } from '../../test/helpers.js';
import { answer, planned, putChange, scripted } from '../../test/planned.js';
import type { ScriptedCall } from '../../test/scripted-agent/index.js';
import { give, waitFor } from '../../test/scripted-agent/play.js';
import { Problem } from '../messages/index.js';
import { askForNeeds, forgetAnswer, wrongWith } from './ask.js';

const changes = ['add-a', 'add-b'];
const finished = ['add-start'];
const right = answer({ 'add-a': {}, 'add-b': { 'add-a': 'It uses a.' } });
const ends = (data: unknown, cost = 0.5): ScriptedCall => [{ end: { data, cost } }];

/** The documents of a project. Nothing here needs OpenSpec, because the session only reads. */
function documents(): string {
  const folder = newFolder("It's (é) 計画");
  for (const name of changes) putChange(folder, name);
  return folder;
}

function ask(calls: ScriptedCall[], { project = documents(), dollars = 5 } = {}) {
  const { agent, received, script } = scripted(...calls);
  const news: string[] = [];
  const clock = new TestClock();
  const result = askForNeeds({
    ...{ agent, project, changes, finished, dollars, clock },
    onNews: (line) => news.push(line),
  });
  return { result, received, news, project, script };
}

/** What a person learns when it does not work. The record has to be there where it says. */
async function problemOf(result: Promise<unknown>) {
  const { message, next } = (await result.catch((error: unknown) => error)) as {
    message: string;
    next: string;
  };
  const record = /The record of the session is in (.+record)\./.exec(next)?.[1];
  return { message, next, record };
}

describe('refuses what cannot be an answer', () => {
  const need = (change: string, why = 'It uses it.') => ({
    'add-a': {},
    'add-b': { [change]: why },
  });
  it.each<[string, unknown, string[]]>([
    ['a right one', right, []],
    ['a need of a finished change', answer(need('add-start')), []],
    [
      'a wrong name',
      answer({ 'add-a': {}, 'add-c': {} }),
      ['"add-b" is missing.', '"add-c" is no change of the list.'],
    ],
    [
      'a wrong name in a need',
      answer(need('add-x')),
      ['"add-b" needs "add-x", which is no change of the list.'],
    ],
    ['a need of itself', answer(need('add-b')), ['"add-b" cannot need itself.']],
    [
      'a change twice',
      { changes: [...right.changes, { name: 'add-a', needs: [] }] },
      ['"add-a" is there twice.'],
    ],
    [
      'a need twice',
      {
        changes: [
          { name: 'add-a', needs: [] },
          { name: 'add-b', needs: [1, 2].map(() => ({ change: 'add-a', why: 'It uses a.' })) },
        ],
      },
      ['"add-b" needs "add-a" twice.'],
    ],
    ...['', ' ', '...', 'One.\nTwo.', 'long '.repeat(100)].map(
      (why): [string, unknown, string[]] => [
        `a reason that is none: ${JSON.stringify(why).slice(0, 20)}`,
        answer(need('add-a', why)),
        ['The reason why "add-b" needs "add-a" is not one sentence of up to 300 letters.'],
      ],
    ),
    ...[
      undefined,
      null,
      'add-a',
      [],
      {},
      { changes: 'all' },
      { changes: [null] },
      { changes: [{ name: 1, needs: [] }] },
      { changes: [{ name: 'add-a' }] },
      { changes: [{ name: 'add-a', needs: ['add-b'] }] },
    ].map((data): [string, unknown, string[]] => [
      `another form: ${JSON.stringify(data)}`,
      data,
      ['The answer does not have the form that was asked for.'],
    ]),
  ])('%s', (_, data, wrong) => {
    expect(wrongWith(data, { changes, finished })).toEqual(wrong);
  });
});

it('tells the same session what is wrong, until its answer can be used', async () => {
  const wrong = answer({ 'add-a': { 'add-c': 'It uses c.' }, 'add-b': {} });
  const { result, received, news } = ask([
    ends(wrong),
    ends({ changes: 'all' }),
    ends(right, 0.75),
  ]);
  expect([...(await result)]).toEqual([
    ['add-a', []],
    ['add-b', [{ change: 'add-a', why: 'It uses a.' }]],
  ]);
  const [first, second, third, ...others] = received();
  expect(others).toEqual([]);
  expect(first).toMatchObject({ readOnly: true, budget: 5 });
  expect(first?.prompt).toContain('- add-a\n- add-b\n');
  expect(second).toMatchObject({ sessionId: 'session-1', readOnly: true, budget: 4.5 });
  // The whole task again, because another session may have to go on with it.
  expect(second?.prompt).toContain(first?.prompt);
  expect(second?.prompt).toContain('- "add-a" needs "add-c", which is no change of the list.\n');
  expect(third?.prompt).toContain('- The answer does not have the form that was asked for.\n');
  expect(news).toEqual([
    expect.stringMatching(/^Scripted agent reads 2 changes now, .* stops at 5 dollars/),
    'The session reported 0.75 dollars. That is its own estimate and not a bill.',
  ]);
});

it('gives up after three answers, and says where the record is', async () => {
  const wrong = answer({ 'add-a': { 'add-c': 'It uses c.' } });
  const { result, received } = ask([ends(wrong), ends(wrong), ends(wrong)]);
  const { message, record = '' } = await problemOf(result);
  expect(message).toBe(
    'Scripted agent gave no usable answer in 3 tries. "add-b" is missing. There are 1 more mistakes like this one.',
  );
  expect(received()).toHaveLength(3);
  expect(readFileSync(join(record, 'sessions.txt'), 'utf8')).toContain('find out which changes');
});

it('gives the session only a copy of the documents, and no way to the project', async () => {
  const project = planned({ 'add-a': {}, 'add-b': {} });
  putChange(project, 'archive/2026-01-02-add-start');
  put(join(project, 'openspec/autobuild.yaml'), 'version: 1\n');
  put(join(project, 'openspec/specs/start/spec.md'), '# Start\n');
  put(join(project, 'src/code.ts'), 'Not a document\n');
  const before = photograph(project);
  const { result, received, script } = ask(
    [
      [
        { write: { 'openspec/changes/add-a/proposal.md': 'Something else\n', 'new.txt': 'new\n' } },
        ...[{ say: 'I look.' }, { waitFor: 'the test has looked' }, ...ends(right)],
      ],
    ],
    { project },
  );
  await waitFor(script, 'agent 1 runs');
  const { folder = '' } = received()[0] ?? {};
  expect(existsSync(join(folder, 'openspec/specs/start/spec.md'))).toBe(true);
  expect(readdirSync(join(folder, 'openspec/changes')).sort()).toEqual(['add-a', 'add-b']);
  expect(existsSync(join(folder, 'openspec/autobuild.yaml'))).toBe(false);
  expect(existsSync(join(folder, 'src'))).toBe(false);
  give(script, 'the test has looked');
  await result;
  expect(photograph(project)).toEqual(before);
  expect(existsSync(folder)).toBe(false);
});

describe('says why nobody knows the order', () => {
  it('at once, when the agent is not on this computer', async () => {
    const { agent, received } = scripted(ends(right));
    const missing = {
      ...agent,
      version: () =>
        Promise.reject(new Problem('It was not found on this computer.', 'Install it.')),
    };
    const project = documents();
    const result = askForNeeds({ agent: missing, project, changes, finished, dollars: 5 });
    await expect(result).rejects.toThrow('It was not found on this computer.');
    expect(received()).toEqual([]);
  });

  it('when a person has to do something first', async () => {
    const failure = {
      failure: 'refused',
      reason: 'Nobody is signed in.',
      next: 'Sign in',
    } as const;
    const { message, next, record } = await problemOf(ask([[{ end: failure }]]).result);
    expect(message).toBe(
      'The service of Scripted agent does not let the run in: Nobody is signed in.',
    );
    expect(next).toBe(
      `Sign in. Then start "openspec-autobuild plan" again. It goes on where it stopped. The record of the session is in ${record ?? ''}.`,
    );
  });

  it('when it costs too much', async () => {
    const wrong = ends({ changes: [] }, 2);
    const { message, next } = await problemOf(ask([wrong, ends(right)], { dollars: 1.5 }).result);
    expect(message).toBe(
      'The session reached its limit of 1.5 dollars before it knew which changes need each other.',
    );
    expect(next).toBe('Allow more, such as with: openspec-autobuild plan --dollars 3');
  });

  it('when it breaks again and again', async () => {
    const crash: ScriptedCall = [{ complain: 'Error: it broke\n' }, { exit: 1 }];
    const { message, next } = await problemOf(ask([crash, crash, crash, crash]).result);
    expect(message).toMatch(
      /^Scripted agent could not find out which changes need each other: .*it broke$/,
    );
    expect(next).toMatch(/record\. Look into it, and start "openspec-autobuild plan" again\.$/);
  });
});

describe('goes on where it stopped', () => {
  const failure = { failure: 'refused', reason: 'Nobody is signed in.' } as const;

  it('with the same session, as long as the documents are the same', async () => {
    const project = documents();
    const calls = [[{ say: 'I read.' }, { end: failure }], ends(right), ends(right)];
    const { agent, received } = scripted(...calls);
    const clock = new TestClock();
    const question = { agent, project, changes, finished, dollars: 5, clock };
    await expect(askForNeeds(question)).rejects.toThrow('Nobody is signed in.');
    expect((await askForNeeds(question)).size).toBe(2);
    const [first, second] = received();
    expect(second).toMatchObject({ sessionId: 'session-1', folder: first?.folder });
    // The answer is there until it is in the plan. The copy is not needed any more.
    expect(existsSync(first?.folder ?? '')).toBe(false);
    expect((await askForNeeds(question)).size).toBe(2);
    expect(received()).toHaveLength(2);
    forgetAnswer(project);
    await askForNeeds(question);
    expect(received()).toHaveLength(3);
  });

  it('with the same session, when it was interrupted while it corrected its answer', async () => {
    const project = documents();
    const wrong = answer({ 'add-a': { 'add-c': 'It uses c.' }, 'add-b': {} });
    const { agent, received } = scripted(
      ends(wrong),
      [{ say: 'I correct it.' }, { end: failure }],
      ends(right, 0.75),
    );
    const clock = new TestClock();
    const question = { agent, project, changes, finished, dollars: 5, clock };
    await expect(askForNeeds(question)).rejects.toThrow('Nobody is signed in.');
    expect((await askForNeeds(question)).size).toBe(2);
    const [, second, third, ...others] = received();
    expect(others).toEqual([]);
    // Nobody pays for a new session that reads everything again, and this one still learns what was wrong.
    expect([second?.sessionId, third?.sessionId]).toEqual(['session-1', 'session-1']);
    expect(third?.prompt).toContain('- "add-a" needs "add-c", which is no change of the list.\n');
  });

  it('and begins anew after three answers that could not be used', async () => {
    const project = documents();
    const wrong = ends({ changes: [] });
    const { agent, received } = scripted(wrong, wrong, wrong, ends(right));
    const question = { agent, project, changes, finished, dollars: 5, clock: new TestClock() };
    await expect(askForNeeds(question)).rejects.toThrow('gave no usable answer in 3 tries');
    expect((await askForNeeds(question)).size).toBe(2);
    expect(received().map(({ sessionId }) => sessionId)).toEqual([
      ...[undefined, 'session-1', 'session-1', undefined],
    ]);
    expect(received()[3]?.prompt).not.toContain('cannot be used');
  });

  it('but with a new one when somebody has edited them', async () => {
    const project = documents();
    const { agent, received } = scripted(
      [{ say: 'I read.' }, { end: failure }],
      ends(right, 0.5),
      ends(right, 0.25),
    );
    const clock = new TestClock();
    const question = { agent, project, changes, finished, dollars: 5, clock };
    const news: string[] = [];
    await expect(askForNeeds(question)).rejects.toThrow('Nobody is signed in.');
    put(join(project, 'openspec/changes/add-a/design.md'), 'Another way\n');
    await askForNeeds(question);
    put(join(project, 'openspec/changes/add-a/design.md'), 'And another one\n');
    await askForNeeds({ ...question, onNews: (line) => news.push(line) });
    const [, second, third] = received();
    expect(second?.sessionId).toBeUndefined();
    // Each start may cost as much as the person allows, and names only its own cost.
    expect([second?.budget, third?.budget]).toEqual([5, 5]);
    expect(news.at(-1)).toMatch(/^The session reported 0\.25 dollars\./);
  });
});

it('waits for a limit and says so, and does not invent a cost', async () => {
  const limit: ScriptedCall = [{ end: { failure: 'limit', reason: 'The limit is reached.' } }];
  const { result, news } = ask([limit, [{ end: { data: right } }]]);
  expect((await result).size).toBe(2);
  expect(news.slice(1)).toEqual([
    expect.stringMatching(/^Waiting since .*The limit is reached\. It tries again at/),
    'What the session cost is not known, because Scripted agent does not report it.',
  ]);
});
