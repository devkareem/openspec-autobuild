// What this computer knows about the commands of the checks: what a session has found out about each, and how it went.
//
// All of it belongs to one state of the project. A command can start anything in it, so after another commit nobody
// knows what it does now, or if it still works. The plan can also come from another computer, where all was different.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runFolderOf } from '../run-folder/index.js';
import { filesOfCommit, lastCommit } from '../safe-workspace/index.js';
import { digest, saveForRun } from './disk.js';
import { behind, markIn, scriptsIn } from './erases.js';
import { PLAN } from './field.js';
import type { Check } from './file.js';
import { placesOf, type Given } from './values.js';

export interface Tried {
  seconds: number;
  /** Why it did not pass. */
  failed?: string;
  /** The last lines that it printed. */
  output: string[];
  /** The file with all of them. */
  log: string;
}

interface Known {
  command: string;
  /** What a session says that it erases, in this state of the code. Null for nothing. */
  looked?: { code: string; erases: string | null };
  /** How it went in this state of the project, and with what it got from the person then. */
  tried?: Tried & { project: string; given: string };
}

interface Kept {
  /** So that a yes from another computer does not count here. It is in no file of the project. */
  salt: string;
  commands: Known[];
}

/** Everything about the checks is in here: their copies, their logs and what is known. */
export const checksIn = (runFolder: string) => join(runFolder, 'checks');
export const folderFor = (project: string) => checksIn(runFolderOf(project));
const fileOf = (project: string) => join(folderFor(project), 'known.json');

function read(project: string): Kept {
  try {
    return JSON.parse(readFileSync(fileOf(project), 'utf8')) as Kept;
  } catch {
    // Then everything is found out once more.
    return { salt: randomUUID(), commands: [] };
  }
}

/** How it stands with one check. */
export type Standing =
  | { is: 'left out' }
  /** No session has looked at this command since the code is as it is now. */
  | { is: 'new' }
  /** It erases this, and the person has not said yes to exactly that. The code is their yes. */
  | { is: 'open'; erases: string; isNamed: boolean; code: string }
  /** It may run, and nobody has tried it with the project as it is now. */
  | { is: 'not tried' }
  | { is: 'passed' | 'failed'; tried: Tried };

/** Looks at the checks with one state of the project. */
export class Memory {
  readonly #project: string;
  readonly #scripts: Record<string, string>;
  /** Apart from what is planned, because no check erases anything because of that. So planning costs no session. */
  readonly code: string;
  /** Everything but the plan itself. */
  readonly #state: string;
  readonly #kept: Kept;

  private constructor(
    project: string,
    files: ReadonlyMap<string, string>,
    packageJson: string | undefined,
  ) {
    const print = (isIn: (path: string) => boolean) =>
      digest(JSON.stringify([...files].filter(([path]) => isIn(path))));
    this.#project = project;
    this.#scripts = scriptsIn(packageJson);
    this.code = print((path) => !path.startsWith('openspec/'));
    this.#state = print((path) => path !== PLAN);
    this.#kept = read(project);
  }

  /** As the last commit is, because a run starts from there. It can also be that of a copy. */
  static async of(project: string, copy = project): Promise<Memory> {
    return new Memory(project, await filesOfCommit(copy), await lastCommit(copy, 'package.json'));
  }

  #find = ({ command }: Pick<Check, 'command'>): Known =>
    this.#kept.commands.find((one) => one.command === command) ?? { command };

  #note(known: Known): void {
    const others = this.#kept.commands.filter(({ command }) => command !== known.command);
    this.#kept.commands = [...others, known];
    saveForRun(fileOf(this.#project), `${JSON.stringify(this.#kept, null, 2)}\n`);
  }

  /** What was said last that it erases, by a session or in the file. So the next session can use the same words. */
  saidBefore = (check: Check): string | undefined =>
    this.#find(check).looked?.erases ?? check.erases;

  noteLook(check: Pick<Check, 'command'>, erases: string | null): void {
    this.#note({ ...this.#find(check), looked: { code: this.code, erases } });
  }

  noteTry(check: Check, tried: Tried, { print }: Given): void {
    this.#note({ ...this.#find(check), tried: { ...tried, project: this.#state, given: print } });
  }

  /** How it went with the project and with everything else as it is now. */
  triedOf(check: Check, { print }: Given): Tried | undefined {
    const { tried } = this.#find(check);
    return tried?.project === this.#state && tried.given === print ? tried : undefined;
  }

  /** What a session or the file says that it erases. */
  #saidOf(check: Check): string[] {
    const said = [check.erases, this.#find(check).looked?.erases].flatMap((one) => one ?? []);
    return [...new Set(said)].map((one) => (/[.!?]$/.test(one) ? one : `${one}.`));
  }

  /** What it erases, as a session, the file or the list says. Undefined when none of them says that it does. */
  #eraseOf(check: Check): string | undefined {
    const found = markIn(behind(check.command, this.#scripts));
    const said = this.#saidOf(check);
    if (said.length) return said.join(' ');
    if (!found && !check.erasesData) return undefined;
    const words = found ? ` There is "${found.mark}" in it: ${found.text}` : '';
    return `Nobody has said which data that is.${words}`;
  }

  erases = (check: Check): boolean => this.#eraseOf(check) !== undefined;

  /** The same for the person, with the places to which its variables lead now, and without what they want to hide. */
  erasedBy(check: Check, { values, hide }: Pick<Given, 'values' | 'hide'>): string | undefined {
    const what = this.#eraseOf(check);
    return what === undefined ? undefined : hide(what + placesOf(what, values));
  }

  standingOf(check: Check, given: Given): Standing {
    if (check.leaveOut) return { is: 'left out' };
    if (this.#find(check).looked?.code !== this.code) return { is: 'new' };
    const what = this.#eraseOf(check);
    if (what !== undefined) {
      // From the values themselves and not from what is shown of them. That can be another sentence as soon as a
      // file is there that a value names, although nobody has changed anything.
      const about = [this.#kept.salt, check.command, what, given.print];
      const code = `yes-${digest(JSON.stringify(about)).slice(0, 6)}`;
      const erases = this.erasedBy(check, given) ?? '';
      const isNamed = this.#saidOf(check).length > 0;
      if (check.mayErase !== code) return { is: 'open', erases, isNamed, code };
    }
    const tried = this.triedOf(check, given);
    if (!tried) return { is: 'not tried' };
    return { is: tried.failed === undefined ? 'passed' : 'failed', tried };
  }
}
