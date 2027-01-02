// Projects whose checks are small scripts, and what these have done.
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bringChecks } from '../src/build-plan/checks.js';
import { readPlan } from '../src/build-plan/file.js';
import { folderFor } from '../src/build-plan/known.js';
import { openQuestions, type CheckQuestion } from '../src/build-plan/questions.js';
import { commitAll, git, newFolder, put, root } from './helpers.js';
import { checksAnswer, planFile, planIn, scriptedWith, type SampleCheck } from './planned.js';
import type { ScriptedCall } from './scripted-agent/index.js';

/** Notes that it ran, and where. What "install" makes is ignored by Git, so it is only there when that ran before. */
const script = (notes: string) => `
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const [name, ...rest] = process.argv.slice(2);
const env = Object.keys(process.env);
appendFileSync(${JSON.stringify(notes)}, JSON.stringify({ name, folder: process.cwd(), env }) + '\\n');
if (name === 'install') writeFileSync('installed.tmp', '');
else if (existsSync('needs-install.txt') && !existsSync('installed.tmp')) {
  console.error('Nothing is installed.');
  process.exit(3);
}
if (name === 'empty') writeFileSync(rest[0], '');
const broken = existsSync('broken.txt') ? readFileSync('broken.txt', 'utf8').split(/\\s+/) : [];
if (broken.includes(name)) {
  for (let i = 1; i <= 20; i++) console.log('line ' + i);
  console.error('\\u001b[31m' + name + ' is broken\\u001b[39m: ' + (existsSync('.env') ? readFileSync('.env', 'utf8') : ''));
  process.exit(7);
}
`;

interface Note {
  name: string;
  folder: string;
  env: string[];
}

/** A project with one commit, in which "node check.mjs <name>" is a check that notes that it ran. */
export function checkedProject(
  files: Record<string, string> = {},
  folder = newFolder("It's (é) 計画"),
) {
  const notes = join(newFolder('notes'), 'ran.txt');
  const all = {
    'check.mjs': script(notes),
    '.gitignore': '*.tmp\n.env\nnode_modules/\n',
    ...files,
  };
  for (const [name, text] of Object.entries(all)) put(join(folder, name), text);
  const ran = (): Note[] =>
    existsSync(notes)
      ? readFileSync(notes, 'utf8')
          .trimEnd()
          .split('\n')
          .map((line) => JSON.parse(line) as Note)
      : [];
  return { project: folder, ran, names: () => ran().map(({ name }) => name) };
}

/** The command of such a check. */
export const command = (name: string, ...rest: string[]) =>
  ['node check.mjs', name, ...rest.map((one) => `"${one.replaceAll('\\', '/')}"`)].join(' ');

/** Such checks, each with its own name. */
export const sampleChecks = (...names: string[]): SampleCheck[] =>
  names.map((name) => ({ name, command: command(name), prepares: name === 'install' }));

export const HEAD = 'version: 1\nbuilder: Scripted agent\n';

/** Looks at the checks of a project as "plan" does, without the changes and without OpenSpec. */
export function checking(project: string, calls: ScriptedCall[], text = HEAD) {
  put(planFile(project), text);
  commitAll(project);
  const scripted = scriptedWith([], calls);
  /** The containers that run since the next check. */
  const left: string[] = [];
  const look = async (agent = scripted.agent) => {
    const news: string[] = [];
    await bringChecks({
      ...{ agent, project, dollars: 5, onNews: (line: string) => news.push(line) },
      containers: () => Promise.resolve(() => Promise.resolve(left.splice(0))),
    });
    const plan = readPlan(planIn(project));
    const questions = await openQuestions(project, plan);
    return { news, plan, questions, about: aboutEach(questions) };
  };
  return { ...scripted, look, left, folder: folderFor(project) };
}

const aboutEach = (questions: readonly CheckQuestion[]) =>
  Object.fromEntries(questions.map((one) => [one.check ?? '', `${one.message} | ${one.next}`]));

/** One call in which the session finds these. */
export const finds = (...checks: SampleCheck[]): ScriptedCall => [
  { end: { data: checksAnswer(...checks), cost: 0.1 } },
];

/** What a session says about one check that is in the plan already. */
export type SampleAnswer = Pick<SampleCheck, 'proves' | 'tests' | 'prepares' | 'erases'>;

/** One call in which the session looks at so many checks of the plan, in their order. */
export const judges = (...answers: SampleAnswer[]): ScriptedCall => [
  {
    end: {
      data: {
        checks: answers.map((answer, i) => ({
          ...{ number: i + 1, proves: `What ${i + 1} proves.`, tests: false, prepares: false },
          ...{ erases: null, ...answer },
        })),
      },
      cost: 0.1,
    },
  },
];

/** The yes that a question asks for. */
export const yesIn = (text = '') => /"(may_erase: yes-\w{6})"/.exec(text)?.[1] ?? 'no yes';

/** What a person does in an editor behind the command of a check. */
export function answerAt(project: string, check: string, line: string): void {
  const text = planIn(project);
  const start = `  - name: ${check}\n`;
  if (text.split(start).length !== 2) throw new Error(`There is no check "${check}":\n${text}`);
  writeFileSync(
    planFile(project),
    text.replace(start, () => `${start}    ${line}\n`),
  );
}

export const commit = (project: string, files: Record<string, string>) => {
  for (const [name, text] of Object.entries(files)) put(join(project, name), text);
  git(project, 'add', '-A');
  git(project, 'commit', '--quiet', '-m', 'more');
};

/** A folder for PATH with this Node and nothing else, such as no agent that is installed beside it. */
export function nodeFolder(): string {
  const folder = newFolder('only Node');
  if (process.platform === 'win32') put(join(folder, 'node.cmd'), `@"${process.execPath}" %*\r\n`);
  else {
    put(join(folder, 'node'), `#!/bin/sh\nexec "${process.execPath}" "$@"\n`);
    chmodSync(join(folder, 'node'), 0o755);
  }
  return folder;
}

/** A check that starts a program which goes on by itself, and then hangs until the test lets it go on. */
export function hangs() {
  const signs = newFolder('signs');
  const [play, helper] = ['play.ts', 'helper.ts'].map((name) =>
    join(root, 'test/scripted-agent', name),
  );
  const script = `import { spawn } from 'node:child_process';
import { waitFor } from ${JSON.stringify(pathToFileURL(play ?? '').href)};
const args = [${JSON.stringify(helper)}, ${JSON.stringify(signs)}, 'helper', 'child'];
spawn(process.execPath, args, { stdio: 'ignore', windowsHide: true, detached: true }).unref();
await waitFor(${JSON.stringify(signs)}, 'it may go on');
`;
  return { script, signs };
}
