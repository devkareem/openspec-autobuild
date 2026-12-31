// Compares the scenes with the specs: every step names a requirement of the program.
import { words } from '../src/scenes/words.ts';
import { requirementsOf } from '../src/scenes/requirements.ts';
import type { Words } from '../src/scenes/format.ts';

/** Says for each step whose requirement is gone, which step it is and what it names. */
export function checkScenes(
  repository: string,
  scenes: Readonly<Record<string, Words>> = words,
): string[] {
  const find = requirementsOf(repository);
  return Object.values(scenes).flatMap(({ title, steps }) =>
    steps.flatMap(({ title: step, shows }) =>
      shows
        .filter((shown) => find(shown) === undefined)
        .map(
          ({ capability, requirement }) =>
            `The step "${step}" of the scene "${title}" shows the requirement "${requirement}" of ${capability}, which is not in openspec/specs or a planned change. Give the step the new name, or change what it tells.`,
        ),
    ),
  );
}
