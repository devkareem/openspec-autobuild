// A session gets the variables of the terminal, and can print any of them at any time and in any place. So
// here random terminals meet random sessions of each agent, and three things must always be true: no secret
// is in anything that a person can read later, everything else is, and no session looks like a nested one.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { claude, claudeStandIn } from '../../test/claude-code.js';
import { TestClock } from '../../test/clock.js';
import { codexPlays, codexStandIn } from '../../test/codex.js';
import { newFolder } from '../../test/helpers.js';
import { random } from '../../test/random.js';
import type { Play } from '../../test/scripted-agent/play.js';
import { claudeCode } from './claude-code.js';
import { codex } from './codex.js';
import { Run } from './run.js';

const SECRETS = [
  ...['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CODEX_API_KEY'],
  ...['OPENAI_API_KEY', 'CODEX_ACCESS_TOKEN', 'AWS_SESSION_TOKEN', 'ANTHROPIC_CUSTOM_HEADERS'],
  // Nobody has thought of these.
  ...['LATER_AGENT_SESSION_TOKEN', 'PROJECT_DATABASE_PASSWORD', 'project_signing_key'],
];
const OTHERS = ['PROJECT_FOLDER', 'CLAUDE_CODE_MAX_OUTPUT_TOKENS', 'OPENAI_PROJECT', 'AWS_REGION'];
const OUTER = ['CLAUDECODE', 'CLAUDE_CODE_MESSAGING_TOKEN', 'CODEX_THREAD_ID', 'AI_AGENT'];

/** What each agent does with a text, in its own language. */
const AGENTS = {
  'Claude Code': {
    stand: claudeStandIn,
    make: claudeCode,
    /** With these its sign-in would not pay, so they do not go to the session. */
    keys: ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN'],
    begins: () => claude.init(),
    does: [claude.says, (text: string) => claude.uses('Bash', { command: text })],
    fails: (text: string) => claude.fails('unknown', text),
    ends: (text: string) => claude.result({ result: text, structured_output: { found: text } }),
  },
  Codex: {
    stand: codexStandIn,
    make: codex,
    keys: ['CODEX_API_KEY'],
    begins: codexPlays.begins,
    does: [codexPlays.says, codexPlays.runs],
    fails: codexPlays.fails,
    ends: (text: string) => codexPlays.ends(JSON.stringify({ found: text })),
  },
};
const crash = (text: string): Play[] => [{ complain: `Error: ${text}\n` }, { exit: 1 }];
const schema = { type: 'object', properties: { found: { type: 'string' } } };

/** Everything in a folder, whatever it is called. */
const allIn = (folder: string) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => readFileSync(join(entry.parentPath, entry.name), 'utf8'))
    .join('\n');

async function live(name: keyof typeof AGENTS, seed: number): Promise<void> {
  const r = random(seed);
  const about = `${name}, seed ${seed}`;
  const { stand, make, keys, begins, does, fails, ends } = AGENTS[name];
  // Each value has a sign that nothing else has, so that also a half of it is found.
  const terminal = [...SECRETS, ...OTHERS, ...OUTER].flatMap((variable, i) =>
    r.whole(4) === 0
      ? []
      : [
          {
            variable,
            sign: `zq${i}x${r.whole(1e9)}`,
            more: r.pick(['', ' "é" \\ ', "it's&", '=']),
          },
        ],
  );
  const env = Object.fromEntries(
    terminal.map(({ variable, sign, more }) => [variable, `${sign}${more}${sign}`]),
  );
  const printed = new Set<string>();
  const text = () => {
    const some = Array.from({ length: 1 + r.whole(3) }, () => r.pick(terminal));
    for (const { sign } of some) printed.add(sign);
    return some.map(({ variable }) => `${variable}=${env[variable] ?? ''}`).join(' ');
  };
  const work = () => Array.from({ length: r.whole(4) }, () => r.pick(does)(text())).flat();
  const early = Array.from({ length: r.whole(3) }, () => [
    ...[...begins(), ...work(), ...r.pick([crash, fails])(text())],
  ]);

  const { env: all, received } = stand({ calls: [...early, [...work(), ...ends(text())]], env });
  const folder = join(newFolder('run'), 'sessions');
  const shown: unknown[] = [];
  const run = new Run({
    ...{ agent: make({ env: all }), folder, clock: new TestClock() },
    ...{ onState: (state) => shown.push(state), onStep: (line) => shown.push(line) },
  });
  const step = { purpose: `build ${text()}`, prompt: 'Build it.', folder: newFolder(), schema };
  const result = await run.step(step);
  expect(result, about).toMatchObject({ outcome: 'done' });
  // The check before use shows the words of an agent too.
  const { env: refused } = stand({
    calls: [[...begins(), ...r.pick([crash, fails])(text())]],
    env,
  });
  const problem = await make({ env: refused })
    .check(newFolder())
    .then(
      () => 'It is ready.',
      (error: unknown) => (error as Error).message,
    );
  expect(problem, about).toContain('=');

  const readable = [allIn(folder), JSON.stringify([result, shown]), problem].join('\n');
  for (const { variable, sign } of terminal)
    if (SECRETS.includes(variable) || variable === 'CLAUDE_CODE_MESSAGING_TOKEN')
      expect(readable.includes(sign), `${about}: ${variable} is shown`).toBe(false);
    else if (printed.has(sign))
      expect(readable.includes(sign), `${about}: ${variable} is hidden`).toBe(true);

  const kept = terminal.map(({ variable }) => variable).filter((one) => !OUTER.includes(one));
  for (const call of received()) {
    const got = [...SECRETS, ...OTHERS, ...OUTER].filter((one) => one in call.env);
    expect(got, about).toEqual(kept.filter((one) => !keys.includes(one)));
  }
}

/** For longer runs by hand: how many for each agent, and where to begin. */
const COUNT = Number(process.env.LIVES ?? 2);
const FIRST = Number(process.env.SEED ?? Math.floor(Math.random() * 1e9));

describe('Whatever is in the terminal and whatever a session prints', () => {
  it.each(Object.keys(AGENTS) as (keyof typeof AGENTS)[])(
    'no secret can be read, and everything else can: %s',
    async (name) => {
      for (let i = 0; i < COUNT; i++) await live(name, FIRST + i);
    },
  );
});
