// How the copy of a run reads for a person.
import { oneLine } from '../messages/index.js';
import type { Copy, Made, Removed } from './copy.js';
import type { NotPassedOn } from './passed-on.js';

/** Not more than some of them, because a project can have hundreds. */
const some = (names: readonly string[], where = '') =>
  names.length > 50
    ? `${names.slice(0, 50).join(', ')}, and ${names.length - 50} more${where}`
    : names.join(', ');
const IN_PLAN = ', which "openspec-autobuild plan --json" lists';

/** What a run gets only after a yes. The plan is where a person says it. */
export function questionLines({ files, folders, values }: NotPassedOn): string[] {
  const ask = (name: string) =>
    `  Does your project need one of them? Then write its name into "${name}" in openspec/autobuild.yaml.`;
  return [
    ...(files.length
      ? [
          `Files that Git ignores and that a run does not get: ${some(files, IN_PLAN)}`,
          ask('files'),
        ]
      : []),
    ...(folders.length
      ? [`Folders that Git ignores and that a run does not get: ${some(folders)}`]
      : []),
    ...(values.length
      ? [`Variables of this terminal that a run does not get: ${values.join(', ')}`, ask('values')]
      : []),
  ];
}

const listed = (names: readonly string[]) => (names.length ? some(names) : 'nothing');

export const madeAsText = (
  { copy, isNew, leftOut, isBehind, different }: Made,
  open: NotPassedOn,
): string =>
  [
    isNew
      ? `The run has its own copy now: ${copy.folder}`
      : `The run has its own copy already, and goes on with it: ${copy.folder}`,
    `Your files and branches stay as they are. Results come back as the branch ${copy.branch}.`,
    `It was made from your commit ${copy.start.slice(0, 7)}.${isBehind ? ' It does not have your newer commits, also no change that you have planned in them.' : ''}`,
    ...(leftOut.length
      ? [
          `These files are not committed, so the copy does not have them as they are now: ${some(leftOut)}`,
        ]
      : []),
    ...(leftOut.length || isBehind
      ? [
          `  Does the run need this? Then ${leftOut.length ? 'commit it, ' : ''}remove the copy with "openspec-autobuild clean", and make it again.`,
        ]
      : []),
    `Ignored files that the run gets: ${listed(copy.files)}`,
    ...(different.length
      ? [
          `These are not the same in the copy, because you or a session has changed them: ${some(different)}`,
          `  Should the run get yours? Then delete them in ${copy.workIn}, and start "openspec-autobuild copy" again.`,
        ]
      : []),
    `Variables that the run gets: ${listed(copy.values)}`,
    ...questionLines(open),
  ]
    .map(oneLine)
    .join('\n');

/** `others` are copies whose project is not where it was. Only matters when there is nothing else to say. */
/** `isMore` when something else was removed already. */
export function removedAsText(
  removed: Removed | undefined,
  others: readonly Copy[] = [],
  isMore = false,
): string {
  const all = removed
    ? [
        removed.wasGone
          ? `The copy of the run was not there any more, and the program has forgotten it now: ${removed.folder}`
          : `The copy of the run is removed: ${removed.folder}`,
        ...(removed.branch === undefined
          ? []
          : [`The results stay in your repository, on the branch ${removed.branch}`]),
        ...(removed.record === undefined
          ? []
          : [`The record and the logs of the sessions stay in ${removed.record}`]),
      ]
    : [
        `There is nothing ${isMore ? 'else ' : ''}to clean up, because this project has no copy of a run.`,
        ...others.flatMap(({ folder, project }) => [
          `But there is one in ${folder}, and its project is not in ${project} any more.`,
          '  Have you renamed or moved your project? Then give it its old place for a moment, and clean up there.',
          '  Have you deleted it? Then take what you need out of this folder, and delete it yourself.',
        ]),
      ];
  return all.map(oneLine).join('\n');
}
