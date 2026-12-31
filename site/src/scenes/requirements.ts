// Finds a requirement of the program by its name. What is in openspec/specs is built. What is only in a
// change that is not archived yet is planned.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Shown, StepWords } from './format.ts';

export type State = 'built' | 'planned';

function namesIn(specs: string, state: State, found: Map<string, State>): void {
  if (!existsSync(specs)) return;
  for (const capability of readdirSync(specs)) {
    const file = join(specs, capability, 'spec.md');
    if (!existsSync(file)) continue;
    // A change can also remove a requirement or give it a new name. Only what it adds is planned.
    let adds = state === 'built';
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      if (state === 'planned' && line.startsWith('## '))
        adds = /^## ADDED Requirements\s*$/i.test(line);
      const name = /^### Requirement:\s*(.+?)\s*$/.exec(line)?.[1];
      const key = `${capability}/${name ?? ''}`;
      if (adds && name !== undefined && !found.has(key)) found.set(key, state);
    }
  }
}

/** Reads all specs of a repository once. The answer is undefined when there is no such requirement. */
export function requirementsOf(repository: string): (shown: Shown) => State | undefined {
  const found = new Map<string, State>();
  namesIn(join(repository, 'openspec/specs'), 'built', found);
  const changes = join(repository, 'openspec/changes');
  for (const change of existsSync(changes) ? readdirSync(changes) : [])
    if (change !== 'archive') namesIn(join(changes, change, 'specs'), 'planned', found);
  return ({ capability, requirement }) => found.get(`${capability}/${requirement}`);
}

/** A step tells several things at once. As long as one of them is planned, the whole step is. */
export const stepIsBuilt = ({ shows }: StepWords, find: (shown: Shown) => State | undefined) =>
  shows.every((shown) => find(shown) === 'built');
