// Codex reports much on its way that sounds like an end and is none. Only what it says about the turn itself
// decides. So here any lines of all recordings come first, in any order, and then a turn ends in a known way.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { codexLines } from '../../test/codex.js';
import { root } from '../../test/helpers.js';
import { random } from '../../test/random.js';
import { CodexOutput } from './codex-output.js';

const line = (event: object) => JSON.stringify(event);
const typeOf = (text: string) => (JSON.parse(text) as { type?: string }).type;

const recordings = readdirSync(join(root, 'test/recordings/codex'))
  .filter((file) => file.endsWith('.jsonl'))
  .map((file) => codexLines(file.replace(/\.jsonl$/, '')));
const isEnd = (text: string) => /^turn\.(completed|failed)$/.test(typeOf(text) ?? '');
const all = recordings.flat();
const ends = all.filter(isEnd);
const others = [
  ...all.filter((text) => !isEnd(text)),
  // A later version can use other words for a trouble that is over again.
  line({ type: 'error', message: 'The service is busy. Trying once more.' }),
  line({ type: 'error' }),
  line({ type: 'item.completed' }),
  line({ type: 'from a later version' }),
];

function outcomeOf(lines: string[]) {
  const output = new CodexOutput({}, 'sign-in', () => 0);
  for (const text of lines) output.read(text);
  const result = output.result({ code: 1, errors: 'Error: it broke\n' });
  if (result.ok) return { ok: true };
  const { ok, failure, reason, until } = result;
  return { ok, failure, reason, until };
}

function live(seed: number): void {
  const r = random(seed);
  const some = (pool: string[]) => Array.from({ length: r.whole(20) }, () => r.pick(pool));
  const before = some([...others, ...ends]);
  const end = r.pick(ends);
  expect(outcomeOf([...before, end]), `seed ${seed}`).toEqual(outcomeOf([end]));
  // Without such an end, it was interrupted, whatever an earlier turn said.
  const cut = [...before, end, line({ type: 'turn.started' }), ...some(others)];
  expect(outcomeOf(cut).ok, `seed ${seed}, without an end`).toBe(false);
}

/** For longer runs by hand: how many, and where to begin. */
const COUNT = Number(process.env.LIVES ?? 2000);
const FIRST = Number(process.env.SEED ?? Math.floor(Math.random() * 1e9));

describe('What Codex says about the turn decides how it ended', () => {
  it('whatever came before, in random order', () => {
    expect(ends.map((end) => outcomeOf([end]).ok)).toContain(true);
    expect(ends.map((end) => outcomeOf([end]).ok)).toContain(false);
    for (let i = 0; i < COUNT; i++) live(FIRST + i);
  });
});
