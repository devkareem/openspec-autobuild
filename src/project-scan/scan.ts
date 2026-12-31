import { findOpenSpec, readChanges, type OpenSpec } from '../openspec/index.js';
import { needRepository } from './git.js';
import { judge, type Reason, type State } from './state.js';

export interface ScannedChange {
  name: string;
  state: State;
  tasks: { finished: number; planned: number };
  reasons: Reason[];
}

/** What programs get as JSON. The version goes up when a field changes its meaning or is removed. */
export interface Scan {
  version: 1;
  project: string;
  openspec: Pick<OpenSpec, 'version' | 'from'>;
  changes: ScannedChange[];
}

/** Lists the unfinished changes of the project that the folder belongs to. Changes nothing. */
export async function scan(folder: string, known?: OpenSpec): Promise<Scan> {
  const openspec = known ?? (await findOpenSpec(folder));
  const { project, changes } = await readChanges(openspec, folder);
  await needRepository(project);
  return {
    version: 1,
    project,
    openspec: { version: openspec.version, from: openspec.from },
    changes: changes.map((change) => ({
      name: change.name,
      tasks: { finished: change.finished, planned: change.planned },
      ...judge(change, openspec.command),
    })),
  };
}
