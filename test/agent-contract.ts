// What the program relies on, for every agent. A new adapter has to pass these tests too.
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type {
  Agent,
  AgentEvent,
  EndedEarly,
  Failure,
  Result,
  Session,
  Task,
} from '../src/agent-sessions/contract.js';
import { newFolder } from './helpers.js';
import { spokeAs, stillRunning } from './running.js';
import type { ReceivedCall } from './scripted-agent/index.js';
import { give, type Play } from './scripted-agent/play.js';

/** What the agent does in one call. Each adapter plays it in the language of its own agent. */
export interface Scene {
  first?: Play[];
  says?: string;
  uses?: { name: string; about: string };
  waits?: true;
  /** What happens after that. Without an end, the program just ends. */
  then?: Play[];
  end?:
    | { text: string; cost: number; data?: unknown }
    | { failure: Exclude<Failure, 'other'>; until?: number };
}

export interface Stage {
  agent: Agent;
  /** Where the signs between the test and its programs are. */
  folder: string;
  received: () => ReceivedCall[];
}

export type MakeStage = (scenes: Scene[]) => Stage;

/** What not every agent says. The check before use has to name it then, and the program goes on without it. */
interface Says {
  /** What a session cost. Without that, it cannot keep a budget either. */
  cost?: boolean;
  /** For how long it waits for its service. */
  wait?: boolean;
}

export async function follow(open: (listener: Parameters<Agent['start']>[1]) => Session) {
  const events: AgentEvent[] = [];
  const lines: string[] = [];
  const session = open({
    onEvent: (event) => events.push(event),
    onLine: (line, from) => lines.push(from === 'errors' ? `errors: ${line}` : line),
  });
  const result = await session.result;
  return { session, result, events: events.filter(({ kind }) => kind !== 'working'), lines };
}

const early = (result: Result): EndedEarly => {
  if (result.ok) throw new Error('It ended well.');
  return result;
};

export function itKeepsTheContract(
  name: string,
  stage: MakeStage,
  { cost: saysCost = true, wait: saysWait = true }: Says = {},
): void {
  const reported = (cost: number) => (saysCost ? cost : undefined);
  const task = (more: Partial<Task> = {}): Task => ({
    ...{ prompt: 'Say hello.', folder: newFolder("It's (é) 計画 & 100%") },
    ...more,
  });
  const good = { text: 'Hello.', cost: 0.25 };
  /** For some agents, the answer at the end is also the last thing that they say. */
  const before = (events: AgentEvent[]) =>
    events.filter((event) => event.kind !== 'text' || event.text !== good.text);

  describe(`${name} keeps the contract`, () => {
    it('tells what it does, and ends with a result', async () => {
      const uses = { name: 'Shell', about: 'echo hello' };
      const { agent } = stage([{ says: 'I say hello.', uses, end: good }]);
      const { session, result, events } = await follow((l) => agent.start(task(), l));
      expect(before(events)).toEqual([
        { kind: 'text', text: 'I say hello.' },
        { kind: 'tool', ...uses },
      ]);
      expect(result).toMatchObject({ ok: true, text: 'Hello.', cost: reported(0.25) });
      expect(session.id).toMatch(/\S/);
      expect(agent.name).toMatch(/\S/);
    });

    it('tells its version', async () => {
      expect(await stage([]).agent.version(newFolder())).toMatch(/^\d+\.\d+\.\d+$/);
    });

    it('gets its task in full, in its folder, also a long one with special characters', async () => {
      const { agent, received } = stage([{ end: good }]);
      const all = task({ prompt: '/start "計画" & %PATH% $HOME `x` \\ \n'.repeat(5000) });
      await follow((l) => agent.start(all, l));
      expect(received()).toMatchObject([{ prompt: all.prompt, folder: all.folder }]);
      expect(received()[0]?.readOnly).toBeUndefined();
    });

    it('works in a folder whose path is not a full one, also when it goes on', async () => {
      const { agent, received } = stage([{ end: good }, { end: good }]);
      const all = task({ folder: 'test/samples' });
      const { session } = await follow((l) => agent.start(all, l));
      const { result } = await follow((l) => agent.continue(session.id ?? '', all, l));
      expect(result).toMatchObject({ ok: true });
      const folder = resolve('test/samples');
      expect(received()).toMatchObject([{ folder }, { folder }]);
    });

    it('continues the same session, and reports the cost of all of it', async () => {
      const { agent, received } = stage([{ end: good }, { end: { text: 'More.', cost: 0.75 } }]);
      const first = await follow((l) => agent.start(task(), l));
      const id = first.session.id ?? '';
      const second = await follow((l) => agent.continue(id, task({ prompt: 'Go on.' }), l));
      expect(received()[1]).toMatchObject({ sessionId: id, prompt: 'Go on.' });
      expect(second.session.id).toBe(id);
      expect(second.result).toMatchObject({ ok: true, text: 'More.', cost: reported(0.75) });
    });

    it('gives a structured answer, and says so when there is none', async () => {
      const schema = {
        ...{ type: 'object', additionalProperties: false, required: ['a "word"'] },
        properties: { 'a "word"': { type: 'string' } },
      };
      const data = { 'a "word"': 'é & %x%' };
      const { agent, received } = stage([{ end: { ...good, data } }, { end: good }]);
      expect((await follow((l) => agent.start(task({ schema }), l))).result).toMatchObject({
        data,
      });
      expect(received()[0]?.schema).toEqual(schema);
      const { result } = await follow((l) => agent.start(task({ schema }), l));
      expect(early(result)).toMatchObject({ failure: 'other', cost: reported(0.25) });
      expect(early(result).reason).toContain('no structured answer');
    });

    it('is told when it may only read, and what it may cost', async () => {
      const { agent, received } = stage([{ end: good }]);
      await follow((l) => agent.start(task({ readOnly: true, budget: 1.5 }), l));
      expect(received()).toMatchObject([{ readOnly: true, ...(saysCost ? { budget: 1.5 } : {}) }]);
    });

    it.each(['limit', 'no money', 'lost session', 'refused'] as const)(
      'names this end by its kind: %s',
      async (failure) => {
        const { agent } = stage([{ end: { failure } }]);
        const { result } = await follow((l) => agent.start(task(), l));
        expect(early(result).failure).toBe(failure);
        expect(early(result).reason).toMatch(/^\S.*\S$/);
        expect(early(result).until).toBeUndefined();
      },
    );

    it('says when a limit ends, if it knows', async () => {
      const until = Date.parse('2026-01-05T15:00:00.000Z');
      const { agent } = stage([{ says: 'I work.', end: { failure: 'limit', until } }]);
      const { result } = await follow((l) => agent.start(task(), l));
      expect(result).toMatchObject({ failure: 'limit', until });
    });

    it('does not know a session that it never had', async () => {
      const { agent } = stage([{ end: { failure: 'lost session' } }]);
      const { result } = await follow((l) =>
        agent.continue('00000000-0000-4000-8000-00000000dead', task(), l),
      );
      expect(early(result).failure).toBe('lost session');
    });

    it('says that it waits for its service by itself', async () => {
      const { agent } = stage([{ waits: true, says: 'It goes on.', end: good }]);
      const { events } = await follow((l) => agent.start(task(), l));
      if (saysWait) expect(events[0]).toMatchObject({ ms: 500 });
      expect(before(events).map(({ kind }) => kind)).toEqual(['waiting', 'text']);
    });

    it('ends early after a crash, with the reason and without a cost', async () => {
      const crash: Play[] = [{ complain: 'Error: out of memory\n' }, { exit: 134 }];
      const { agent } = stage([{ says: 'I work.', then: crash }]);
      const { result, lines, session } = await follow((l) => agent.start(task(), l));
      expect(early(result)).toMatchObject({ failure: 'other', cost: undefined });
      expect(early(result).reason).toContain('Error: out of memory');
      expect(lines).toContain('errors: Error: out of memory');
      expect(session.id).toMatch(/\S/);
    });

    it('ends early when it did nothing at all', async () => {
      const { agent } = stage([{ then: [{ exit: 0 }] }]);
      const { result } = await follow((l) => agent.start(task(), l));
      expect(early(result)).toMatchObject({ failure: 'other' });
    });

    it('ends early when its folder is gone, and nothing is thrown', async () => {
      const { agent } = stage([]);
      const { result } = await follow((l) =>
        agent.start(task({ folder: join(newFolder(), 'gone') }), l),
      );
      expect(early(result)).toMatchObject({ failure: 'other', cost: undefined });
      expect(early(result).reason).toMatch(/The folder .*gone is not there\./);
    });

    it('passes on whole lines, and unknown ones do no harm', async () => {
      const odd = ['{"type":"from a later version","event":1}', 'no JSON at all', '[]', 'null', ''];
      const bytes = [...Buffer.from('{"half":"of a line, 計"}\r\n')];
      // In the middle of the last letter, which has three bytes.
      const middle = bytes.length - 5;
      const first: Play[] = [
        { print: odd.map((line) => `${line}\n`).join('') },
        { printBytes: bytes.slice(0, middle) },
        { pause: 100 },
        { printBytes: bytes.slice(middle) },
      ];
      const { agent } = stage([{ first, end: good }]);
      const { result, lines } = await follow((l) => agent.start(task(), l));
      expect(result.ok).toBe(true);
      const start = lines.indexOf(odd[0] ?? '');
      expect(lines.slice(start, start + 6)).toEqual([...odd, '{"half":"of a line, 計"}']);
    });

    it('has ended only when everything has ended that it started', async () => {
      const { agent, folder } = stage([
        { says: 'I start a server.', then: [{ start: 'server', holdsOutput: true }], end: good },
      ]);
      const { result } = await follow((l) => agent.start(task(), l));
      const { pid } = await spokeAs(folder, 'server');
      expect(result).toMatchObject({ ok: true, text: 'Hello.' });
      expect(result.left?.join()).toMatch(new RegExp(`node.*\\(${pid}\\)`));
      expect(await stillRunning(folder, 'server')).toBe(false);
    });

    // macOS only shows the variables, so there is no way to find the second one there.
    it.each([{}, ...(process.platform === 'darwin' ? [] : [{ clean: true as const }])])(
      'also with a program whose parent has ended at once: %j',
      async (how) => {
        const { agent, folder } = stage([
          { says: 'I start a server.', then: [{ start: 'lost', orphan: true, ...how }], end: good },
        ]);
        // So the program between the agent and the server is gone before anybody can look.
        give(folder, 'the parent of lost may end');
        const { result } = await follow((l) => agent.start(task(), l));
        const { pid } = await spokeAs(folder, 'lost');
        expect(result.left?.join()).toMatch(new RegExp(`node.*\\(${pid}\\)`));
        expect(result.unsure).toBeUndefined();
        expect(await stillRunning(folder, 'lost')).toBe(false);
      },
    );

    it('stops with everything that it started', async () => {
      const { agent, folder } = stage([
        { says: 'I start a server.', then: [{ start: 'server' }, { waitFor: 'never' }] },
      ]);
      const session = agent.start(task());
      expect(await stillRunning(folder, 'server')).toBe(true);
      await session.stop('The test wants that.');
      expect(await session.result).toMatchObject({
        ...{ ok: false, failure: 'other', reason: 'The test wants that.' },
      });
      expect(await stillRunning(folder, 'server')).toBe(false);
    });
  });
}
