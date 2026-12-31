// What the specs themselves say about the order. Nobody has to notice that, and nobody can take it out.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  readRequirements,
  type OpenSpec,
  type Requirements,
  type Used,
} from '../openspec/index.js';
import { filesIn, remove } from './disk.js';
import type { Need } from './file.js';

const some = (names: string[]) =>
  names.length > 2
    ? `${names
        .slice(0, 2)
        .map((name) => `"${name}"`)
        .join(', ')} and ${names.length - 2} more`
    : names.map((name) => `"${name}"`).join(' and ');

function reasonFor(used: readonly Used[], from: string): string {
  const parts = (['modifies', 'removes', 'renames'] as const).flatMap((how) => {
    const names = used.filter((one) => one.how === how).map(({ name }) => name);
    return names.length
      ? [`${how} the requirement${names.length > 1 ? 's' : ''} ${some(names)}`]
      : [];
  });
  return `It ${parts.join(', and ')} that ${from} adds.`;
}

/** A change that touches what another unfinished one adds comes after that one. */
export function needsFromSpecs(all: ReadonlyMap<string, Requirements>): Map<string, Need[]> {
  const keyOf = ({ spec, name }: { spec: string; name: string }) => JSON.stringify([spec, name]);
  const bringers = new Map<string, string[]>();
  for (const [change, { brings }] of all)
    for (const key of brings.map(keyOf)) bringers.set(key, [...(bringers.get(key) ?? []), change]);
  return new Map(
    [...all].map(([change, { uses }]) => {
      const found = new Map<string, Used[]>();
      for (const used of uses) {
        const from = bringers.get(keyOf(used)) ?? [];
        // It can also give a requirement another name and then change it. That is its own then.
        if (from.includes(change)) continue;
        for (const other of from) found.set(other, [...(found.get(other) ?? []), used]);
      }
      return [
        change,
        [...found].map(([other, used]) => ({ change: other, why: reasonFor(used, other) })),
      ];
    }),
  );
}

/** Several programs of OpenSpec at a time are faster than one, and all of them would take the whole computer. */
const AT_ONCE = 4;

/** All that OpenSpec wants to see in a proposal before it reads the specs. */
const PROPOSAL = '## Why\n\nThe specs are read.\n\n## What Changes\n\n- Nothing\n';

/**
 * Lets OpenSpec read the specs of these changes. It reads them only of a change whose proposal it likes, and a
 * change can also have none. So it gets a copy with nothing but the specs, where every change has the same
 * proposal. In this way no change is missing, also none that is not ready.
 * When no spec even has a word for touching something that is there, nothing can follow from them. Then nobody
 * is asked, because that is one start of a program for each change.
 */
export async function readSpecs(
  openspec: OpenSpec,
  project: string,
  changes: readonly string[],
): Promise<Map<string, Requirements>> {
  const found = new Map<string, Requirements>();
  const place = mkdtempSync(join(tmpdir(), 'openspec-autobuild-specs-'));
  try {
    const left: string[] = [];
    let isTouched = false;
    for (const change of changes) {
      const inside = (at: string) => join(at, 'openspec/changes', change);
      const specs = filesIn(join(inside(project), 'specs'));
      if (specs.length === 0) continue;
      left.push(change);
      for (const file of specs) {
        const text = readFileSync(join(inside(project), 'specs', file));
        isTouched ||= /modified|removed|renamed/i.test(text.toString());
        const target = join(inside(place), 'specs', file);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, text);
      }
      writeFileSync(join(inside(place), 'proposal.md'), PROPOSAL);
    }
    const work = async () => {
      for (let change = left.shift(); change !== undefined; change = left.shift())
        found.set(change, await readRequirements(openspec, place, change));
    };
    // All of them have to be over before their folder goes away, also when one could not read something.
    const all = await Promise.allSettled(Array.from({ length: isTouched ? AT_ONCE : 0 }, work));
    for (const one of all) if (one.status === 'rejected') throw one.reason;
    return found;
  } finally {
    remove(place);
  }
}
