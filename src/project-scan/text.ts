import { oneLine } from '../messages/index.js';
import { columns } from './columns.js';
import type { Scan, ScannedChange } from './scan.js';

function describe({ reasons }: ScannedChange): string[] {
  return reasons.flatMap(({ message, next }, i) => {
    const [first = '', ...rest] = message
      .replaceAll('\r', '')
      .split('\n')
      .filter((line) => line.trim());
    return [
      `  - ${first}`,
      ...rest.map((line) => `    ${line}`),
      // The same step for several reasons is said once, after the last of them.
      ...(reasons[i + 1]?.next === next ? [] : [`    Next: ${next}`]),
    ];
  });
}

/** The same content as the JSON, for people. */
export function asText({ project, openspec, changes }: Scan): string {
  const count =
    changes.length === 0
      ? 'Nothing is left to build. This project has no unfinished changes.'
      : changes.length === 1
        ? '1 change is not finished:'
        : `${changes.length} changes are not finished:`;
  const names = changes.map(({ name }) => oneLine(name));
  const width = Math.max(0, ...names.map(columns));
  const lines = [
    `Project: ${project}`,
    `OpenSpec: ${openspec.version}, from this ${openspec.from}`,
    '',
    count,
    ...changes.flatMap((change, i) => {
      const name = names[i] ?? '';
      const { finished, planned } = change.tasks;
      const words = planned === 1 ? 'task' : 'tasks';
      const line = `${name}${' '.repeat(width - columns(name))}  ${change.state.padEnd(20)}  ${finished} of ${planned} ${words}`;
      return [line, ...describe(change)];
    }),
  ];
  return lines.map(oneLine).join('\n');
}
