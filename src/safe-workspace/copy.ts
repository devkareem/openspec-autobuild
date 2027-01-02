// The copy of the project that a run works in. Git makes it, and Git brings the results back. It shares
// nothing with the repository of the person and does not know where that is.
import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statfsSync,
} from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { alone, atRest, writeWhole } from '../agent-sessions/index.js';
import { Problem } from '../messages/index.js';
import { whyItFailed } from '../programs/index.js';
import { runFolderOf, runFolders } from '../run-folder/index.js';
import { askGit, git, lines, LONG, names, notCommitted, typed } from './git.js';
import {
  checkFiles,
  differentIn,
  isOneOf,
  passOn,
  withoutDoubles,
  type Agreed,
} from './passed-on.js';
import { checkPlain } from './plain.js';
import { programsIn } from './used.js';

/** What is kept about the copy of a run, in the folder of the run and not in the copy itself. */
export interface Copy {
  version: 1;
  /** The folder of the project of the person. */
  project: string;
  /** The copy. It has the whole repository. */
  folder: string;
  /** Where the sessions work. Only when the project is a part of its repository, this is a folder in the copy. */
  workIn: string;
  /** Where the record and the logs of the sessions are. They stay when the copy is removed. */
  record: string;
  /** The branch of the run, in the copy and in the repository of the person. */
  branch: string;
  /** The commit that it began with. */
  start: string;
  /** When it was made, such as 2026-01-05T10:00:00.000Z. */
  made: string;
  files: string[];
  /** Names of variables, and never their values. */
  values: string[];
}

/**
 * What is being made or removed has this name, and never the one of a copy. So the disk says how far it came,
 * and the note does not have to. Nobody works in such a folder, and its name is from this program. So it is the
 * only thing that is ever removed without a look into it.
 */
const partOf = ({ folder }: Copy) => `${folder}-part`;
/**
 * A copy that somebody wants to remove has this name while the program looks at it. Nobody uses it then, and nobody
 * else knows this name. So nobody can save anything in it after the look. It is a whole copy and can hold work, so it
 * only ever gets its own name back, or that of a part.
 */
const heldOf = ({ folder }: Copy) => `${folder}-held`;

export interface CopySettings {
  /** The folder of the project. */
  project: string;
  agreed: Agreed;
  /** Another folder in which the copy is made, such as on another drive. Everything else in it stays. */
  folder?: string;
  /** How many bytes are free where this folder is. */
  freeIn?: (folder: string) => number;
}

export interface Made {
  copy: Copy;
  /** False when it was there already. */
  isNew: boolean;
  /** Files of the person that are not committed, so the copy does not have them as they are now. */
  leftOut: string[];
  /** The copy does not have the last commit of the person. */
  isBehind: boolean;
  /** Agreed files that are not the same in the copy, because the person or a session has changed them. */
  different: string[];
}

const noteIn = (runFolder: string) => join(runFolder, 'copy.json');

/** Undefined when it is damaged, or not there. */
function parseNote(runFolder: string): Copy | undefined {
  try {
    const copy = JSON.parse(readFileSync(noteIn(runFolder), 'utf8')) as Copy;
    const paths = [copy.project, copy.folder, copy.workIn];
    return paths.every((path) => typeof path === 'string') ? copy : undefined;
  } catch {
    return undefined;
  }
}

/** What is noted in the folder of a run. Undefined when there is nothing. */
function readNote(runFolder: string): Copy | undefined {
  const file = noteIn(runFolder);
  if (!existsSync(file)) return undefined;
  const copy = parseNote(runFolder);
  if (!copy)
    throw new Problem(
      `The note about the copy of this project cannot be read, so nobody knows where the copy is: ${file}`,
      `Look for a folder called work-… in ${runFolder}, or in the one that you had named with "--folder", and take what you need out of it. Then delete that folder and this note, and try again.`,
    );
  if ((copy.version as number) === 1) return copy;
  throw new Problem(
    `The copy of the run in ${copy.folder} was made by another version of this program.`,
    'Use that version to go on with the run, or to clean up.',
  );
}

const writeNote = (runFolder: string, copy: Copy) => {
  writeWhole(noteIn(runFolder), `${JSON.stringify(copy, null, 2)}\n`);
};

/** The notes of all projects. One that cannot be read is the matter of whoever needs it. */
const allNotes = (): { runFolder: string; copy: Copy }[] =>
  runFolders().flatMap((runFolder) => {
    const copy = parseNote(runFolder);
    return copy ? [{ runFolder, copy }] : [];
  });

/**
 * The folder of the run that has a note for the project that this folder is in, or for the copy that it is in. As
 * for every other command, the project is the nearest one with the folder "openspec". So one around it never counts.
 */
function findRun(folder: string): string | undefined {
  const copies = allNotes().map(({ runFolder, copy }) => ({
    runFolder,
    places: [copy.folder, copy.workIn].map(placeOf),
  }));
  for (let at = real(folder); ; at = dirname(at)) {
    // Also when its note is damaged, and nobody can read the name of the project in it.
    if (existsSync(at) && existsSync(noteIn(runFolderOf(at)))) return runFolderOf(at);
    const found = copies.find(({ places }) => places.includes(placeOf(at)));
    if (found || existsSync(join(at, 'openspec')) || dirname(at) === at) return found?.runFolder;
  }
}

/** The copy of the project that this folder is in. Undefined when there is none to work in. */
export function findCopy(folder: string): Copy | undefined {
  const runFolder = findRun(folder);
  const copy = runFolder === undefined ? undefined : readNote(runFolder);
  return copy && existsSync(copy.folder) ? copy : undefined;
}

/** Copies whose project is not where it was, such as after somebody has renamed its folder. */
export const copiesWithoutProject = (): Copy[] =>
  allNotes()
    .map(({ copy }) => copy)
    .filter(
      (copy) =>
        !existsSync(copy.project) && [copy.folder, heldOf(copy), partOf(copy)].some(existsSync),
    );

/** Two starts at the same time would use the same folder. */
function onlyOne<Value>(runFolder: string, work: () => Promise<Value>): Promise<Value> {
  mkdirSync(runFolder, { recursive: true, mode: 0o700 });
  const busy = new Problem(
    'Another program makes or removes the copy of this project now.',
    'Wait until it is done, and try again.',
  );
  return alone(runFolder, busy, work);
}

/** So much stays free on the disk, because a full one harms other programs too. */
const FREE = 1024 ** 3;
const inGB = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

const windows = process.platform === 'win32';
const wordsOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** If this is how the system says that somebody uses a file or a folder. */
const isInUse = (error: unknown) =>
  /^(EPERM|EACCES|EBUSY|ENOTEMPTY)$/.test((error as NodeJS.ErrnoException).code ?? '');

/**
 * Something can look into a folder for a moment, such as a virus scanner, and nobody can move or remove it then.
 * This ends ten seconds after the first try, because otherwise a program uses it that does not end by itself.
 */
export async function patiently(work: () => Promise<void>): Promise<void> {
  for (let end: number | undefined; ;) {
    try {
      await work();
      return;
    } catch (error) {
      end ??= Date.now() + 10_000;
      if (Date.now() >= end || !isInUse(error)) throw error;
    }
    await sleep(250);
  }
}

/** Windows itself refuses to move a folder that somebody uses. Elsewhere this does, in the same way. */
async function refuseInUse(folder: string): Promise<void> {
  const programs = await programsIn(folder);
  if (programs.length)
    throw Object.assign(new Error(programs.slice(0, 5).join(', ')), { code: 'EBUSY' });
}

/**
 * Some tools take away the right to write into the folders of their packages, and then nobody can remove what is in
 * there. Windows knows no such right for a folder.
 */
export function allowChanges(folder: string): void {
  if (windows) return;
  try {
    chmodSync(folder, 0o700);
  } catch {
    // It belongs to another user. Removing says so, if that matters.
  }
  for (const entry of readdirSync(folder, { withFileTypes: true }))
    if (entry.isDirectory()) allowChanges(join(folder, entry.name));
}

/** Nothing behind a link is touched. */
async function removePart(copy: Copy): Promise<void> {
  const part = partOf(copy);
  try {
    if (existsSync(part)) allowChanges(part);
    await patiently(() => rm(part, { recursive: true, force: true }));
  } catch (error) {
    throw new Problem(
      `This folder is left of a copy and cannot be removed now: ${part}. ${wordsOf(error)}`,
      'Nobody needs anything in it. Close what you have open there, and start "openspec-autobuild clean" again. If that does not help, it has files of another user, such as of a container, and you have to delete it yourself with the rights for that.',
    );
  }
}

/** The last step, when nothing of the copy is left. */
async function forget(runFolder: string): Promise<void> {
  const file = noteIn(runFolder);
  try {
    await patiently(() => rm(file, { force: true }));
  } catch (error) {
    throw new Problem(
      `The copy of the run is gone, but the note about it cannot be removed now: ${wordsOf(error)}`,
      `Close the program that has it open, and delete this file yourself: ${file}`,
    );
  }
}

/** Nobody knows if it is gone for good. `otherwise` says what to do when it is. */
const notThere = ({ folder }: Copy, otherwise: string) =>
  new Problem(
    `The copy of the run in ${folder} is not there.`,
    `If it is on a drive that is not connected, connect it, and try again. Otherwise ${otherwise}`,
  );

/** A path as the system knows it, also when its last parts, or its drive, are not there. */
export function real(path: string): string {
  if (existsSync(path)) return realpathSync.native(path);
  const above = dirname(path);
  return above === path ? path : join(real(above), relative(above, path));
}
/** The same for each way to write one path. Only to compare it. */
const placeOf = (path: string) => (windows ? real(path).toLowerCase() : real(path));

/** If a path is in this folder, or is the folder itself. */
export const isInside = (folder: string, path: string) =>
  `${placeOf(path)}${sep}`.startsWith(`${placeOf(folder)}${sep}`);

/** The folder of the whole repository, which can have more in it than the project. */
export async function repositoryOf(project: string): Promise<string> {
  const answer = await askGit(project, ['rev-parse', '--show-toplevel', 'HEAD']);
  const [top] = lines(answer.out);
  if (answer.code === 0 && top !== undefined) return resolve(top);
  throw new Problem(
    `Git has no commit for the project in ${project}, and a run starts from the last one: ${whyItFailed(answer).replace(/^fatal: /, '')}`,
    'Make sure that the project is in a Git repository with at least one commit, and try again.',
  );
}

/** A new folder in this one, with a name that nobody else has. Gives back the name that the copy gets. */
function newPlace(repository: string, parent: string): string {
  const OTHER = 'with: openspec-autobuild copy --folder <folder>';
  if (isInside(repository, parent))
    throw new Problem(
      `The copy cannot be in ${parent}, because that is inside of your repository. Tools would mix both up there.`,
      `Choose a folder outside of it ${OTHER}`,
    );
  try {
    mkdirSync(parent, { recursive: true });
    for (;;) {
      const folder = join(parent, `work-${randomBytes(2).toString('hex')}`);
      if (readdirSync(parent).some((one) => one.startsWith(basename(folder)))) continue;
      mkdirSync(`${folder}-part`);
      return folder;
    }
  } catch (error) {
    throw new Problem(
      `The copy cannot be made in ${parent}: ${wordsOf(error)}`,
      `Choose a folder on a drive that is there, and that you may write into, ${OTHER}`,
    );
  }
}

export const reallyFreeIn = (folder: string) => {
  const { bavail, bsize } = statfsSync(folder);
  return bavail * bsize;
};

/** The files of the last commit are there twice: as they are, and as Git keeps them. */
export async function checkRoom(
  repository: string,
  folder: string,
  free: number,
  next = 'Make room, or choose another drive with: openspec-autobuild copy --folder <folder>',
): Promise<void> {
  const files = names(await git(repository, ['ls-tree', '-r', '-l', '-z', 'HEAD']));
  const size = files.reduce((sum, line) => sum + (Number(line.split(/\s+/)[3]) || 0), 0);
  const kept = lines(await git(repository, ['count-objects', '-v'])).reduce(
    (sum, line) => sum + Number(/^size(?:-pack)?: (\d+)$/.exec(line)?.[1] ?? 0) * 1024,
    0,
  );
  if (free >= size + kept + FREE) return;
  throw new Problem(
    `The copy needs ${inGB(size + kept)}, and only ${inGB(free)} are free in ${folder}. At least ${inGB(FREE)} should stay free, and packages and builds need more.`,
    next,
  );
}

/** One that the repository does not have yet, and no earlier run of this project. */
async function newBranch(project: string, repository: string): Promise<string> {
  const args = ['for-each-ref', '--format=%(refname:short)', 'refs/heads'];
  const all = [...lines(await git(repository, args)), ...readdirSync(runFolderOf(project))];
  const taken = all.map((name) => name.toLowerCase());
  const day = `autobuild-${new Date().toLocaleDateString('sv-SE')}`;
  for (let number = 1; ; number++) {
    const name = number === 1 ? day : `${day}-${number}`;
    if (!taken.some((one) => one === name || one.startsWith(`${name}/`))) return name;
  }
}

/**
 * Settings that only count in the repository or the folder of the person. Without them, the files of the copy
 * would have other ends of lines, and its commits another author.
 */
const SETTINGS = ['core.autocrlf', 'core.eol', 'core.symlinks', 'user.name', 'user.email'];
/**
 * With these, Git keeps files of its own in each repository, also when nothing is in progress. Some people have them
 * for all of theirs, and "clean" could not tell such a copy from one with open work.
 */
const WITHOUT = ['rerere.enabled', 'core.fsmonitor', 'core.splitIndex'];

async function howToClone(repository: string): Promise<string[]> {
  const found = new Map<string, string>();
  for (const line of names(await git(repository, ['config', '--list', '-z']))) {
    const [name = '', ...value] = line.split('\n');
    found.set(name, value.join('\n'));
  }
  // Somebody has cloned this one without old contents, and Git cannot pass on what is not there.
  const isPartial = [...found.keys()].some((name) => /^remote\..*\.promisor$/.test(name));
  const settings = [...found].filter(([name]) => SETTINGS.includes(name));
  // The place of the copy can be longer than that of the project.
  if (windows) settings.push(['core.longpaths', 'true']);
  settings.push(...WITHOUT.map((name): [string, string] => [name, 'false']));
  return [
    ...(isPartial ? ['--depth=1'] : []),
    ...settings.flatMap(([name, value]) => ['--config', `${name}=${value}`]),
  ];
}

/** Only the history of the last commit. So no other branch, no stash and nothing that was deleted gets there. */
export async function clone(repository: string, folder: string, branch: string): Promise<void> {
  // The person can have chosen another name than "origin" for all of their clones.
  const how = ['--quiet', '--no-local', '--single-branch', '--origin', 'origin'];
  // Otherwise the log of the new branch would name the folder of the person.
  const silent = ['-c', 'core.logAllRefUpdates=false'];
  // Git can keep names in one other form, in which nobody sees what is in progress. "clean" knows only this one.
  const plain = ['-c', 'init.defaultRefFormat=files'];
  const all = [...silent, ...plain, 'clone', ...how, ...(await howToClone(repository))];
  const answer = await askGit(dirname(folder), [...all, '--', repository, folder], {
    longest: LONG,
  });
  if (answer.code !== 0)
    throw new Problem(
      `Git cannot make a copy of ${repository}: ${whyItFailed(answer).replace(/^(fatal|error): /, '')}`,
      `Something is missing or not allowed in your project, in your settings of Git, or on the disk. This command shows it in any other folder, and when it works, try again: git clone --no-local ${typed(repository)} tried`,
    );
  await git(folder, ['checkout', '--quiet', '-b', branch]);
  await git(folder, ['remote', 'remove', 'origin']);
}

/** What a person has planned matters most: without it, there is nothing to build. */
const leftOutOf = async (repository: string) =>
  (await notCommitted(repository)).sort(
    (a, b) => Number(b.includes('openspec/')) - Number(a.includes('openspec/')),
  );

/** Makes the copy for a run, or gives back the one that is there, because a run goes on where it stopped. */
export function makeCopy(settings: CopySettings): Promise<Made> {
  const { project, folder } = settings;
  const { files, values } = settings.agreed;
  const agreed = { files: withoutDoubles(files), values: [...values] };
  const runFolder = runFolderOf(project);
  const parent = resolve(folder ?? runFolder);
  return onlyOne(runFolder, async () => {
    const known = readNote(runFolder);
    if (known) {
      await giveBack(known);
      // Then the program has ended while it made or removed this one.
      const isBrokenOff = existsSync(partOf(known));
      await removePart(known);
      if (existsSync(known.folder)) {
        if (folder === undefined || parent === dirname(known.folder))
          return bringUpToDate(runFolder, known, agreed);
        throw new Problem(
          `This project has a copy for a run already, in ${known.folder}.`,
          'Go on with that one, or remove it first with: openspec-autobuild clean',
        );
      }
      if (!isBrokenOff)
        throw notThere(known, 'start "openspec-autobuild clean" first, and make a new one.');
      await forget(runFolder);
    }
    return makeNew(runFolder, { ...settings, agreed }, parent);
  });
}

async function makeNew(
  runFolder: string,
  { project, agreed, freeIn = reallyFreeIn }: CopySettings,
  parent: string,
): Promise<Made> {
  const repository = await repositoryOf(project);
  await checkFiles(project, agreed.files);
  const leftOut = await leftOutOf(repository);
  const branch = await newBranch(project, repository);
  const folder = newPlace(repository, parent);
  const inside = relative(real(repository), real(project));
  const copy: Copy = {
    ...{ version: 1, project, folder, workIn: join(folder, inside) },
    // Each run has its own, so that a new one never goes on with the sessions of an earlier one.
    ...{ record: join(runFolder, branch), branch, start: '' },
    ...{ made: new Date().toISOString(), files: [...agreed.files], values: [...agreed.values] },
  };
  const part = partOf(copy);
  writeNote(runFolder, copy);
  try {
    await checkRoom(repository, part, freeIn(part));
    await clone(repository, part, branch);
    if (!existsSync(join(part, inside)))
      throw new Problem(
        `Your last commit does not have the folder ${inside}, where the project is.`,
        'Commit it, and try again.',
      );
    await passOn(project, { folder: part, workIn: join(part, inside) }, agreed.files);
    copy.start = (await git(part, ['rev-parse', 'HEAD'])).trim();
    writeNote(runFolder, copy);
    await patiently(() => rename(part, folder));
  } catch (error) {
    // If this is not possible now, the next start does it.
    await removePart(copy)
      .then(() => forget(runFolder))
      .catch(() => undefined);
    throw error;
  }
  return { copy, isNew: true, leftOut, isBehind: false, different: [] };
}

/**
 * The person can have agreed to more since, or taken something back. What holds for a new copy holds for this one
 * too, so the same plan always gets the same answer.
 */
async function bringUpToDate(
  runFolder: string,
  copy: Copy,
  agreed: { files: string[]; values: string[] },
): Promise<Made> {
  const hasFile = (file: string) => existsSync(join(copy.workIn, file));
  await checkFiles(copy.project, agreed.files);
  // A session can have changed them, and then nobody else has that. So the program never deletes one itself.
  const left = copy.files.filter((file) => !isOneOf(agreed.files, file) && hasFile(file));
  if (left.length)
    throw new Problem(
      `The plan does not name ${left.join(', ')} any more, and the copy of the run still has that.`,
      `Delete it in ${copy.workIn}, when nobody needs what is in it there, and try again. Or write its name into "files" again.`,
    );
  await passOn(
    copy.project,
    copy,
    agreed.files.filter((file) => !hasFile(file)),
  );
  const now = { ...copy, ...agreed };
  writeNote(runFolder, now);
  const repository = await repositoryOf(copy.project);
  const head = (await git(repository, ['rev-parse', 'HEAD'])).trim();
  const isThere = await askGit(copy.folder, ['cat-file', '-e', `${head}^{commit}`]);
  return {
    ...{ copy: now, isNew: false, leftOut: await leftOutOf(repository) },
    isBehind: isThere.code !== 0,
    different: differentIn(copy.project, copy.workIn, agreed.files),
  };
}

export interface Removed {
  /** Where the copy was. */
  folder: string;
  /** Somebody else had removed it already, and only the note about it was left. */
  wasGone?: true;
  /** The branch with the results, when something was finished. It stays. */
  branch?: string;
  /** The folder with the record and the logs, when a session has worked. It stays too. */
  record?: string;
}

/**
 * Removes the copy of a run, with what a session has left running. The branch, the report and the logs stay.
 * Undefined when there is none. It only removes a plain copy, and keeps every other one.
 */
export async function removeCopy(folder: string): Promise<Removed | undefined> {
  const runFolder = findRun(folder);
  if (runFolder === undefined) return undefined;
  return onlyOne(runFolder, async () => {
    const copy = readNote(runFolder);
    if (!copy) return undefined;
    await giveBack(copy);
    const isBrokenOff = existsSync(partOf(copy));
    await removePart(copy);
    const isThere = existsSync(copy.folder);
    await atRest(copy.record, async () => {
      if (isThere) await removeWhole(copy);
    });
    // Beside the note, somebody has deleted it. In another place, its drive can be away, and nobody can tell.
    if (!isThere && !isBrokenOff && dirname(copy.folder) !== runFolder)
      throw notThere(
        copy,
        `you have deleted it. Then delete this file too, and it is forgotten: ${noteIn(runFolder)}`,
      );
    await forget(runFolder);
    const ref = ['rev-parse', '--verify', '--quiet', `refs/heads/${copy.branch}`];
    const hasBranch = existsSync(copy.project) && (await askGit(copy.project, ref)).code === 0;
    return {
      folder: copy.folder,
      ...(isThere || isBrokenOff ? {} : { wasGone: true }),
      ...(hasBranch ? { branch: copy.branch } : {}),
      ...(existsSync(copy.record) ? { record: copy.record } : {}),
    };
  });
}

/**
 * Takes the copy out of the reach of everybody first, and then looks at it. The other way round, a file that somebody
 * saves after the look would be lost. This waits until no program uses the copy any more.
 */
async function removeWhole(copy: Copy): Promise<void> {
  const held = heldOf(copy);
  await whenUnused(copy, copy.folder, () => rename(copy.folder, held));
  try {
    // Somebody can still have come in just before it had this name.
    await whenUnused(copy, held, () => checkPlain(copy, held));
    await whenUnused(copy, held, () => rename(held, partOf(copy)));
  } catch (error) {
    await giveBack(copy);
    throw error;
  }
  await removePart(copy);
}

/** Also when a program has ended while it looked at the copy. Nobody knows then what is in it. */
async function giveBack(copy: Copy): Promise<void> {
  const held = heldOf(copy);
  if (!existsSync(held)) return;
  try {
    await patiently(() => rename(held, copy.folder));
  } catch (error) {
    throw new Problem(
      `The copy of the run is in ${held} now, and cannot get its own name back: ${wordsOf(error)}`,
      `Close what you have open there. If there is another folder ${copy.folder} now, take what you need out of that one and delete it. Then try again.`,
    );
  }
}

/** Waits until no program uses the copy, which is `at` this place now. Until then, nothing of it is removed. */
async function whenUnused(copy: Copy, at: string, work: () => Promise<void>): Promise<void> {
  try {
    await patiently(async () => {
      await refuseInUse(at);
      await work();
    });
  } catch (error) {
    if (error instanceof Problem) throw error;
    throw new Problem(
      `The copy in ${copy.folder} cannot be removed now${isInUse(error) ? ', because a program uses it' : ''}: ${wordsOf(error)}`,
      'Close what you have open there, such as an editor, and go to another folder in each terminal. Then clean up again. Nothing was removed.',
    );
  }
}
