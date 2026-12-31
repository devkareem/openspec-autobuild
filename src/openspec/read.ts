import { Problem } from '../messages/index.js';
import { whyItFailed } from '../programs/index.js';
import { TESTED, type OpenSpec } from './find.js';
import { Part, WrongShape } from './shape.js';

/** A file that has to exist before a change can be built, and the name OpenSpec has for it. */
export interface Missing {
  artifact: string;
  file: string;
}

/** An error in the words of OpenSpec, and the command of OpenSpec that shows it. */
export interface Fault {
  message: string;
  seenWith: 'status' | 'validate';
}

export interface Change {
  name: string;
  finished: number;
  planned: number;
  missing: Missing[];
  faults: Fault[];
}

export interface Changes {
  /** The folder that holds the folder "openspec". */
  project: string;
  changes: Change[];
}

interface Failure {
  code: string;
  message: string;
  fix: string | undefined;
}

/** OpenSpec describes its own errors in a list named "status". */
export function failures(answer: Part): Failure[] {
  const status = answer.part('status');
  if (!status.given) return [];
  return status
    .list()
    .filter((entry) => entry.part('severity').text() === 'error')
    .map((entry) => ({
      code: entry.part('code').text(),
      message: entry.part('message').text(),
      fix: entry.part('fix').given ? entry.part('fix').text() : undefined,
    }));
}

/** Asks OpenSpec one question. Its exit code says nothing here: it is 1 when any change has an error. */
export async function ask<T>(
  openspec: OpenSpec,
  folder: string,
  args: string[],
  read: (answer: Part) => T,
): Promise<T> {
  const line = `${openspec.command} ${args.join(' ')}`;
  const answer = await openspec.run(args, folder);
  let data: unknown;
  try {
    data = JSON.parse(answer.out);
  } catch {
    throw new Problem(
      `OpenSpec ${openspec.version} gave no usable answer to "${line}": ${whyItFailed(answer)}`,
      `See what is wrong with: ${line}`,
    );
  }
  try {
    return read(new Part(data));
  } catch (error) {
    if (!(error instanceof WrongShape)) throw error;
    throw new Problem(
      `OpenSpec ${openspec.version} answered "${line}" in a form that this program does not know: ${error.message}.`,
      `Update openspec-autobuild, or use OpenSpec ${TESTED}, which it was tested with.`,
    );
  }
}

const noRoot = ({ command }: OpenSpec, folder: string) =>
  new Problem(
    `There is no OpenSpec project in ${folder} or in a folder above it.`,
    `Go to the folder of your project, or set OpenSpec up here with: ${command} init`,
  );

/** The folder of the project. OpenSpec can also take one from elsewhere, and that is not this project. */
function readProject(answer: Part, openspec: OpenSpec, folder: string): string {
  const [failure] = failures(answer);
  if (failure) {
    if (/^no_(openspec_root|root_with_registered_stores)$/.test(failure.code))
      throw noRoot(openspec, folder);
    throw stopped(failure);
  }
  const root = answer.part('root');
  const path = root.part('path').text();
  const source = root.part('source');
  switch (source.text()) {
    case 'nearest':
      return path;
    case 'implicit':
    case 'global_default':
      throw noRoot(openspec, folder);
    case 'declared':
      throw new Problem(
        `The changes of this project are in an OpenSpec store in ${path}, and not in the project itself.`,
        'Start this program in the folder of the store.',
      );
    default:
      throw new WrongShape(`root.source is "${source.text()}", which is new`);
  }
}

export const stopped = ({ message, fix }: Failure) =>
  new Problem(
    `OpenSpec cannot read this project: ${message}`,
    fix ?? 'Correct what OpenSpec names, and scan again.',
  );

function readTasks(answer: Part) {
  return new Map(
    answer
      .part('changes')
      .list()
      .map((entry) => [
        entry.part('name').text(),
        {
          finished: entry.part('completedTasks').number(),
          planned: entry.part('totalTasks').number(),
        },
      ]),
  );
}

/** What has to be written before the tasks can be done: missing files, and what these need themselves. */
function readMissing(entry: Part): Missing[] {
  const artifacts = entry
    .part('artifacts')
    .list()
    .map((artifact) => ({
      artifact: artifact.part('id').text(),
      file: artifact.part('outputPath').text(),
      there: ['done', 'skipped'].includes(artifact.part('status').text()),
      requires: artifact
        .part('requires')
        .list()
        .map((id) => id.text()),
    }));
  const needed = new Set<string>();
  const need = (id: string) => {
    const artifact = artifacts.find((a) => a.artifact === id);
    if (!artifact || artifact.there || needed.has(id)) return;
    needed.add(id);
    artifact.requires.forEach(need);
  };
  entry
    .part('applyRequires')
    .list()
    .forEach((id) => {
      need(id.text());
    });
  return artifacts
    .filter(({ artifact }) => needed.has(artifact))
    .map(({ artifact, file }) => ({ artifact, file }));
}

function readFiles(answer: Part) {
  const [failure] = failures(answer);
  if (failure) throw stopped(failure);
  return new Map(
    answer
      .part('changes')
      .list()
      .map((entry) => {
        const faults = failures(entry).map(({ message }) => message);
        return [
          entry.part('changeName').text(),
          { faults, missing: faults.length ? [] : readMissing(entry) },
        ];
      }),
  );
}

function readValidation(answer: Part) {
  const [failure] = failures(answer);
  if (failure) throw stopped(failure);
  return new Map(
    answer
      .part('items')
      .list()
      .filter((item) => item.part('type').text() === 'change')
      .map((item) => {
        const issues = item
          .part('issues')
          .list()
          .filter((issue) => issue.part('level').text() !== 'INFO')
          .map((issue) => {
            const path = issue.part('path').text();
            const message = issue.part('message').text();
            return path === 'file' ? message : `${path}: ${message}`;
          });
        if (item.part('valid').yes()) return [item.part('id').text(), []];
        return [
          item.part('id').text(),
          issues.length ? issues : ['OpenSpec found an error and did not describe it.'],
        ];
      }),
  );
}

/** Every change that is not archived, with what OpenSpec knows about it. Changes nothing. */
export async function readChanges(openspec: OpenSpec, folder: string): Promise<Changes> {
  const [list, status, validation] = await Promise.allSettled([
    ask(openspec, folder, ['list', '--json'], (answer) => ({
      project: readProject(answer, openspec, folder),
      tasks: readTasks(answer),
    })),
    ask(openspec, folder, ['status', '--all', '--json'], readFiles),
    ask(openspec, folder, ['validate', '--changes', '--strict', '--json'], readValidation),
  ]);
  // One after another, so that the same mistake always gives the same message.
  if (list.status === 'rejected') throw list.reason;
  if (status.status === 'rejected') throw status.reason;
  if (validation.status === 'rejected') throw validation.reason;

  const { project, tasks } = list.value;
  // OpenSpec itself passes over hidden folders, except in its list.
  const names = [...tasks.keys()].filter((name) => !name.startsWith('.')).sort();
  const same = (other: Map<string, unknown>) =>
    other.size === names.length && names.every((name) => other.has(name));
  if (!same(status.value) || !same(validation.value))
    throw new Problem(
      'The changes of this project were edited while they were read.',
      'Scan again when nobody is adding or removing a change.',
    );

  return {
    project,
    changes: names.map((name) => {
      const { finished, planned } = tasks.get(name) ?? { finished: 0, planned: 0 };
      const { faults, missing } = status.value.get(name) ?? { faults: [], missing: [] };
      const issues = (validation.value.get(name) ?? []).filter((text) => !faults.includes(text));
      return {
        name,
        finished,
        planned,
        missing,
        faults: [
          ...faults.map((message) => ({ message, seenWith: 'status' as const })),
          ...issues.map((message) => ({ message, seenWith: 'validate' as const })),
        ],
      };
    }),
  };
}
