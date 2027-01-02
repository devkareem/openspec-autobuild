// The scripted agent: program.ts <folder of the script> [the session to continue]
// When that folder has one called "checks", a task about the checks of a project is played from there.
// It speaks a small language of its own, so that the program cannot depend on that of one real agent.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ScriptedCall } from './index.ts';
import { give, noteCall, play, readInput } from './play.ts';

const [place = '', sessionId] = process.argv.slice(2);
const say = (event: object) => process.stdout.write(`${JSON.stringify(event)}\n`);

const input = JSON.parse(await readInput()) as { schema?: object };
const isForChecks = JSON.stringify(input.schema ?? {}).includes('"checks":');
const folder = isForChecks && existsSync(join(place, 'checks')) ? join(place, 'checks') : place;
const read = (name: string): unknown => JSON.parse(readFileSync(join(folder, name), 'utf8'));
const number = noteCall(folder, { ...input, sessionId, folder: process.cwd() });
give(folder, `agent ${number + 1} runs`, `${process.pid} ${Date.now()}`);
const known = existsSync(join(folder, 'known.json')) ? (read('known.json') as string[]) : [];
const id = sessionId ?? `session-${number + 1}`;

if (sessionId !== undefined && !known.includes(sessionId)) {
  say({ end: { failure: 'lost session', reason: `There is no session ${sessionId}.` } });
  process.exit(1);
}
const calls = read('script.json') as ScriptedCall[];
const steps = calls[number];
if (!steps) {
  say({ end: { failure: 'other', reason: `The script has no call ${number + 1}.` } });
  process.exit(1);
}
say({ session: id });
writeFileSync(join(folder, 'known.json'), JSON.stringify([...new Set([...known, id])]));

for (const step of steps) {
  if ('forget' in step) writeFileSync(join(folder, 'known.json'), '[]');
  else if ('say' in step || 'use' in step || 'waits' in step || 'end' in step) say(step);
  else await play([step], folder);
}
