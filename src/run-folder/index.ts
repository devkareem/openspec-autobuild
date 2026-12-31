// Where everything about the runs of a project is, outside of the project itself. So no tool takes it for a
// part of the project, and no session finds it there.
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/**
 * `~/.openspec-autobuild/<short id>`. One project always gets the same one, from every folder below it and
 * however its path is written. The names are short, because Windows allows only so many letters in a path.
 * This does not make the folder.
 */
export function runFolderOf(project: string): string {
  const id = createHash('sha256').update(realpathSync.native(project)).digest('hex').slice(0, 8);
  return join(homedir(), '.openspec-autobuild', id);
}
