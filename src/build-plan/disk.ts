// Everything that this folder reads from the project and writes for the person.
import { createHash } from 'node:crypto';
import {
  accessSync,
  constants,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { rewriteWhole, writeWhole } from '../agent-sessions/index.js';
import { Problem } from '../messages/index.js';
import { notUtf8, PLAN } from './field.js';

/**
 * All files in a folder, by their paths in it, also those behind links, as OpenSpec sees them. Hidden ones
 * belong to the programs that make them, such as an editor or macOS. Only one of OpenSpec says something.
 */
export function filesIn(
  folder: string,
  isLeftOut: (path: string) => boolean = () => false,
): string[] {
  const found: string[] = [];
  const look = (path: string, above: readonly string[]) => {
    const real = realpathSync.native(join(folder, path));
    // A link can lead back to a folder that it is in.
    if (above.includes(real)) return;
    for (const name of readdirSync(join(folder, path)).sort()) {
      const inside = path ? `${path}/${name}` : name;
      if (isLeftOut(inside)) continue;
      const about = statSync(join(folder, inside), { throwIfNoEntry: false });
      if (about?.isDirectory()) look(inside, [...above, real]);
      else if (about?.isFile() && (!name.startsWith('.') || name === '.openspec.yaml'))
        found.push(inside);
    }
  };
  if (existsSync(folder)) look('', []);
  return found;
}

/** The fingerprint of a text or of the content of a file. */
export const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

/** Git can write the ends of lines in another way when somebody changes the branch. That is no edit. */
export const printOf = (file: string) =>
  digest(Buffer.from(readFileSync(file, 'latin1').replaceAll('\r\n', '\n'), 'latin1'));

/** The plan of a project as it is in the file, to the letter. Undefined when there is none. */
export function textOfPlan(project: string): string | undefined {
  const file = join(project, PLAN);
  if (!existsSync(file)) return undefined;
  const bytes = readFileSync(file);
  try {
    // Without this, a letter in another encoding would be lost for good when the file is written.
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw notUtf8();
  }
}

const cannotSave = (file: string, error: unknown) =>
  new Problem(
    `The file ${file} cannot be written: ${error instanceof Error ? error.message : String(error)}`,
    'Make sure that there is room on the disk, that this program may write into this folder and this file, and that no other program holds the file. Then try again. What was in the file before is still there.',
  );

/** Asked before a session costs something, because its answer goes into this file. */
export function checkPlanCanBeSaved(project: string): void {
  const file = join(project, PLAN);
  try {
    accessSync(existsSync(file) ? file : dirname(file), constants.W_OK);
  } catch (error) {
    throw cannotSave(file, error);
  }
}

/** Writes all of the new text or nothing, so that the old one is never lost. */
function save(file: string, write: () => void): void {
  try {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    write();
  } catch (error) {
    try {
      rmSync(`${file}.new`, { force: true });
    } catch {
      // What went wrong first matters more.
    }
    throw cannotSave(file, error);
  }
}

export function savePlan(project: string, text: string): void {
  checkPlanCanBeSaved(project);
  const named = join(project, PLAN);
  const isThere = existsSync(named);
  // A link stays a link.
  const file = isThere ? realpathSync(named) : named;
  save(file, () => {
    if (isThere) rewriteWhole(file, text);
    else writeWhole(file, text, 0o666);
  });
}

/** Removes a copy that is not needed any more. That somebody holds it is no reason to stop anything. */
export function remove(folder: string): void {
  try {
    rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  } catch {
    // It is left behind then.
  }
}

/** For the folder of the run, where only the person may read. */
export const saveForRun = (file: string, text: string) => {
  save(file, () => {
    writeWhole(file, text);
  });
};
