// What the specs of a change do to the requirements of a project, as OpenSpec itself reads them.
import type { OpenSpec } from './find.js';
import { ask, failures, stopped } from './read.js';
import { WrongShape } from './shape.js';

export interface Requirement {
  /** The capability that it belongs to. The same name in another one is another requirement. */
  spec: string;
  name: string;
}

/** A requirement that has to be there before the change. */
export interface Used extends Requirement {
  how: 'modifies' | 'removes' | 'renames';
}

export interface Requirements {
  /** Those that are there after the change and were not before, also under a new name. */
  brings: Requirement[];
  uses: Used[];
}

/** Reads the specs of one change. Changes nothing. */
export const readRequirements = (
  openspec: OpenSpec,
  folder: string,
  change: string,
): Promise<Requirements> =>
  ask(
    openspec,
    folder,
    ['show', change, '--type', 'change', '--json', '--deltas-only'],
    (answer) => {
      const [failure] = failures(answer);
      if (failure) throw stopped(failure);
      const found: Requirements = { brings: [], uses: [] };
      for (const delta of answer.part('deltas').list()) {
        const spec = delta.part('spec').text();
        const named = (key: string, part: string) => ({
          spec,
          name: delta.part(key).part(part).text().trim(),
        });
        const operation = delta.part('operation').text();
        switch (operation) {
          case 'ADDED':
            found.brings.push(named('requirement', 'name'));
            break;
          case 'MODIFIED':
            found.uses.push({ ...named('requirement', 'name'), how: 'modifies' });
            break;
          case 'REMOVED':
            found.uses.push({ ...named('requirement', 'name'), how: 'removes' });
            break;
          case 'RENAMED':
            found.uses.push({ ...named('rename', 'from'), how: 'renames' });
            found.brings.push(named('rename', 'to'));
            break;
          default:
            throw new WrongShape(`the operation "${operation}" of a requirement is new`);
        }
      }
      return found;
    },
  );
