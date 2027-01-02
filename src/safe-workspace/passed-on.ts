// What a run gets from the person that is not in a commit: files that Git ignores, and variables of the
// terminal. The plan names each of them, and approving it is the yes. Everything else is only named here.
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
} from 'node:fs';
import { basename, dirname, join, posix } from 'node:path';
import { Problem } from '../messages/index.js';
import { askGit, git, names } from './git.js';

/** What the person agreed to, by name. It is never a value. */
export interface Agreed {
  /** Paths in the project, such as ".env". */
  files: readonly string[];
  /** Names of variables. */
  values: readonly string[];
}

export interface NotPassedOn {
  files: string[];
  /** Folders that Git ignores as a whole, such as installed packages. */
  folders: string[];
  values: string[];
}

/** What the system itself sets, so that a program can run at all. Nothing of it is about the project. */
const OF_SYSTEM = [
  /^(PATH|PATHEXT|HOME|HOMEDRIVE|HOMEPATH|USER|USERNAME|LOGNAME|USERPROFILE|USERDOMAIN|USERDOMAIN_ROAMINGPROFILE|LOGONSERVER)$/i,
  /^(SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC|OS|COMPUTERNAME|HOSTNAME|PUBLIC|ALLUSERSPROFILE|PSMODULEPATH|DRIVERDATA)$/i,
  /^(APPDATA|LOCALAPPDATA|PROGRAMDATA|(COMMON)?PROGRAMFILES(\(X86\))?|(COMMON)?PROGRAMW6432|NUMBER_OF_PROCESSORS|PROCESSOR_\w+)$/i,
  /^(TEMP|TMP|TMPDIR|SHELL|SHLVL|PWD|OLDPWD|_|PROMPT|MSYSTEM|EXEPATH|TERM|COLORTERM|NO_COLOR|FORCE_COLOR)$/i,
  /^(LANG|LANGUAGE|LC_\w+|TZ|XDG_\w+|__CF_USER_TEXT_ENCODING)$/i,
  // Whoever does not want to be counted does not want it in a run either.
  /^(DO_NOT_TRACK|OPENSPEC_TELEMETRY)$/i,
];
/** The settings and the sign-in of an agent. Who pays is decided elsewhere, and no agent works without them. */
const OF_AGENT = /^(ANTHROPIC|CLAUDE|CODEX)_|^(CLAUDECODE|AI_AGENT)$/i;

const isOfSystem = (name: string) => OF_SYSTEM.some((all) => all.test(name));
const isAlwaysThere = (name: string) => OF_AGENT.test(name) || isOfSystem(name);

/** On Windows, "Path" and "PATH" are the same variable. */
const isVariableOf = (all: readonly string[], name: string) =>
  all.some((one) =>
    process.platform === 'win32' ? one.toUpperCase() === name.toUpperCase() : one === name,
  );

/** The variables for a session: those of the system and of the agent, and those agreed to. */
export const environment = (
  values: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv =>
  Object.fromEntries(
    Object.entries(env).filter(([name]) => isAlwaysThere(name) || isVariableOf(values, name)),
  );

/**
 * The variables for a command of the project, such as its tests: those of the system, and those agreed to. No agent
 * has a part in it, so it gets no sign-in of one. A test could spend money with that, or a package could take it.
 */
export const environmentOfProject = (
  values: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv =>
  Object.fromEntries(
    Object.entries(env).filter(([name]) => isOfSystem(name) || isVariableOf(values, name)),
  );

/** Those that a project often needs come first, so that nobody overlooks them. */
const bySettings = (a: string, b: string) =>
  Number(basename(b).startsWith('.env')) - Number(basename(a).startsWith('.env')) ||
  (a < b ? -1 : 1);

/** What is there and a run does not get. Only the person knows if the project needs any of it. */
export async function notPassedOn(
  project: string,
  { files, values }: Agreed,
  env: NodeJS.ProcessEnv = process.env,
): Promise<NotPassedOn> {
  const ignored = ['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory'];
  const all = names(await git(project, ignored)).sort(bySettings);
  return {
    files: all.filter((name) => !name.endsWith('/') && !isOneOf(files, name)),
    // Git also names a folder in which only some files are ignored, and then each of them too.
    folders: all.filter(
      (name) =>
        name.endsWith('/') && !all.some((other) => other !== name && other.startsWith(name)),
    ),
    values: Object.keys(env)
      .filter((name) => !isAlwaysThere(name) && !isVariableOf(values, name))
      .sort(),
  };
}

/** As Git writes it, however a person has written it. */
const plain = (file: string) =>
  posix.normalize(process.platform === 'win32' ? file.replaceAll('\\', '/') : file);

/**
 * The same for each name of one file. Windows and macOS do not tell names apart that only differ in their case,
 * and macOS can write a letter such as ü in two ways.
 */
export const keyOf = (file: string) =>
  process.platform === 'linux' ? plain(file) : plain(file).normalize('NFC').toLowerCase();

/** If this file is one of them, however each name is written. */
export const isOneOf = (all: readonly string[], file: string) =>
  all.some((one) => keyOf(one) === keyOf(file));

/** Each file once, and as Git writes it. */
export const withoutDoubles = (files: readonly string[]): string[] =>
  files.filter((file, i) => !isOneOf(files.slice(0, i), file)).map(plain);

/** If Git ignores a file, and does not have it either. */
const isIgnored = async (folder: string, file: string) =>
  (await askGit(folder, ['check-ignore', '--quiet', '--', file])).code === 0;

/** Asked before anything is made. A person can repair it then, and later nobody is there. */
export async function checkFiles(project: string, files: readonly string[]): Promise<void> {
  const PLACE = '"files" in openspec/autobuild.yaml';
  for (const file of files) {
    const about = statSync(join(project, file), { throwIfNoEntry: false });
    if (!about)
      throw new Problem(
        `The run should get the file ${file}, but it is not in ${project}.`,
        `Put it there, or take it out of ${PLACE}.`,
      );
    if (!about.isFile())
      throw new Problem(
        `The run should get ${file}, but that is a folder, and a yes counts for one file.`,
        `Name each file that it needs in ${PLACE}.`,
      );
    if (!(await isIgnored(project, file)))
      throw new Problem(
        `The run should get the file ${file} as an ignored one, but Git does not ignore it.`,
        `Commit it if it belongs to the project, and take it out of ${PLACE}. Otherwise add it to .gitignore.`,
      );
  }
}

/** Git reads some signs in a rule as something else. */
const asRule = (file: string) => `/${file.replace(/[\\*?[\]]/g, '\\$&').replace(/ $/, '\\ ')}`;

/**
 * Puts these files into the copy. The rule that ignores one can be a change that is not committed yet, or one
 * that only this computer has. Then the copy would not know it, and a secret would get into a commit. So the
 * copy gets a rule of its own for each.
 */
export async function passOn(
  project: string,
  copy: { folder: string; workIn: string },
  files: readonly string[],
): Promise<void> {
  const prefix = (await git(copy.workIn, ['rev-parse', '--show-prefix'])).trim();
  const rules = join(copy.folder, '.git/info/exclude');
  mkdirSync(dirname(rules), { recursive: true });
  for (const file of files) {
    appendFileSync(rules, `${asRule(prefix + file)}\n`);
    if (!(await isIgnored(copy.workIn, file)))
      throw new Problem(
        `The file ${file} is not ignored in your last commit, so the run would commit it.`,
        'Commit your .gitignore first, and try again.',
      );
    const target = join(copy.workIn, file);
    // A link that is part of the project can lead back to the same file.
    if (existsSync(target)) continue;
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(project, file), target);
  }
}

/** Those that are not the same in both, or no file any more. Nobody else knows which of the two is right. */
export const differentIn = (project: string, workIn: string, files: readonly string[]): string[] =>
  files.filter((file) => {
    const [one, other] = [join(project, file), join(workIn, file)];
    return !statSync(other).isFile() || !readFileSync(one).equals(readFileSync(other));
  });
