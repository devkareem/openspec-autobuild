// The folder of the repository. Astro puts this code into another file before it runs, so the place of the
// file says nothing, and the folder is looked for from there upward.
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

function find(folder: string): string {
  if (existsSync(join(folder, 'pnpm-workspace.yaml'))) return folder;
  if (dirname(folder) === folder)
    throw new Error(
      'The website has to be inside of its repository, because the documents are there.',
    );
  return find(dirname(folder));
}

export const REPOSITORY = find(import.meta.dirname);
