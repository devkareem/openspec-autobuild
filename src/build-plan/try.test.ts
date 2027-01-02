// What happens with the checks between two looks at a plan. A scripted agent finds them, and they really run.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  answerAt,
  checkedProject,
  checking,
  command,
  commit,
  finds,
  hangs,
  HEAD,
  judges,
  nodeFolder,
  sampleChecks,
  yesIn,
} from '../../test/checked.js';
import { withoutPath } from '../../test/claude-code.js';
import { commitAll, git, newFolder, put, root } from '../../test/helpers.js';
import {
  checksAnswer,
  computerWithChecks,
  editPlan,
  planFile,
  planIn,
  planned,
  scriptedWith,
} from '../../test/planned.js';
import { stillRunning } from '../../test/running.js';
import { give, waitFor } from '../../test/scripted-agent/play.js';
import { asProblem } from '../messages/index.js';
import { bringChecks } from './checks.js';
import { readPlan } from './file.js';
import { folderFor } from './known.js';
import { openQuestions } from './questions.js';

const copiesIn = (folder: string) => readdirSync(folder).filter((name) => name.startsWith('copy-'));

// As in the terminal of somebody who works with these agents. No test reaches one, and the values are made up.
const SIGN_INS = ['ANTHROPIC_API_KEY', 'CLAUDE_CODE_OAUTH_TOKEN', 'CODEX_API_KEY'];
for (const name of SIGN_INS) process.env[name] = 'made-up-sign-in';

const two = sampleChecks('lint', 'tests');

describe('tries each check with the project as it is now', () => {
  it('again and again as long as it fails, because the person has most likely repaired something', async () => {
    const { project, names } = checkedProject({ 'broken.txt': 'tests' });
    const { look, receivedForChecks } = checking(project, [finds(...two), judges({}, {})]);
    expect((await look()).about.tests).toMatch(/^It FAILS already, .* It ended with code 7\. \|/);
    expect(names()).toEqual(['lint', 'tests']);
    // What is not committed is not in the copy.
    put(join(project, 'broken.txt'), 'nothing');
    expect((await look()).about).toHaveProperty('tests');
    expect(names()).toEqual(['lint', 'tests', 'tests']);
    commit(project, {});
    const { news, questions, plan } = await look();
    expect(questions).toEqual([]);
    expect(plan.checks[1]).not.toHaveProperty('failed');
    expect(news.at(-1)).toMatch(/^ {2}It passed after \d+ seconds?\.$/);
    expect(receivedForChecks()).toHaveLength(2);
    const before = names().length;
    expect((await look()).news).toEqual([]);
    expect(names()).toHaveLength(before);
  });

  it('also when it passed before a commit that has broken it', async () => {
    const { project, names } = checkedProject();
    const { look } = checking(project, [finds(...two), judges({}, {})]);
    expect((await look()).questions).toEqual([]);
    commit(project, { 'broken.txt': 'tests' });
    // Without another look, nobody can approve the plan with what was true before.
    const open = await openQuestions(project, readPlan(planIn(project)));
    expect(open.map(({ check }) => check)).toEqual(['lint', 'tests']);
    const { about, plan } = await look();
    expect(Object.keys(about)).toEqual(['tests']);
    expect(plan.checks[1]?.failed).toBe('It ended with code 7.');
    expect(names()).toEqual(['lint', 'tests', 'lint', 'tests']);
  });

  it('and asks no session when only the plans are different, and does nothing for the plan itself', async () => {
    const { project, names } = checkedProject();
    const { look, receivedForChecks } = checking(project, [finds(...two)]);
    await look();
    commit(project, {});
    expect((await look()).news).toEqual([]);
    commit(project, { 'openspec/changes/add-a/proposal.md': 'Another one\n' });
    expect((await look()).questions).toEqual([]);
    expect(names()).toEqual(['lint', 'tests', 'lint', 'tests']);
    expect(receivedForChecks()).toHaveLength(1);
  });

  it('and nothing else, as long as what prepares the copy does not work', async () => {
    const { project, names } = checkedProject({ 'broken.txt': 'install', 'needs-install.txt': '' });
    const { look } = checking(project, [finds(...sampleChecks('lint', 'install'))]);
    const { about } = await look();
    expect(about.install).toMatch(/^It FAILS already/);
    expect(about.lint).toMatch(/^It was not tried yet, because "install" has to work first\./);
    expect(names()).toEqual(['install']);
    // When the run should repair that, the others are tried too, and the person learns what that means for them.
    answerAt(project, 'install', 'repair_first: true');
    expect((await look()).questions).toEqual([]);
    expect(names()).toEqual(['install', 'install', 'lint']);
  });

  it('and prepares each new copy, also when the person did not say what does that', async () => {
    const { project, names } = checkedProject({ 'broken.txt': 'tests', 'needs-install.txt': '' });
    const text = `${HEAD}checks:
  - name: tests
    command: ${command('tests')}
    minutes: 5
  - name: install
    command: ${command('install')}
    minutes: 5
`;
    const { look } = checking(project, [judges({ tests: true }, { prepares: true })], text);
    await look();
    expect(planIn(project)).toContain('    prepares: true\n');
    await look();
    expect(names()).toEqual(['install', 'tests', 'install', 'tests']);
  });
});

describe('does not try what the person does not want to wait for', () => {
  const plan = (more: string) => `${HEAD}checks:
  - name: lint
    command: ${command('lint')}
    minutes: 5
  - name: tests # slow
    command: ${command('tests')}
    minutes: 90
    try: false
${more}`;

  it('and shows that', async () => {
    const { project, names } = checkedProject();
    const { look } = checking(project, [judges({}, {})], plan(''));
    const { questions, plan: shown } = await look();
    expect(questions).toEqual([]);
    expect(names()).toEqual(['lint']);
    expect(shown.checks.map(({ seconds }) => seconds)).toEqual([expect.any(Number), undefined]);
  });

  it('also when the others could need it. Then they show that', async () => {
    const { project, names } = checkedProject({ 'needs-install.txt': '' });
    const { look } = checking(project, [judges({}, {})], plan('    prepares: true\n'));
    expect((await look()).about).toEqual({
      lint: expect.stringMatching(/^It FAILS already, .* code 3\./) as string,
    });
    expect(names()).toEqual(['lint']);
  });

  it('also after it has reached its limit', async () => {
    const { project } = checkedProject({ 'hang.mjs': 'setInterval(() => undefined, 1000);\n' });
    const text = `${HEAD}checks:\n  - name: tests\n    command: node hang.mjs\n    minutes: 0.02\n`;
    const { look } = checking(project, [judges({})], text);
    expect((await look()).about.tests).toMatch(
      /It did not end within 0\.02 minutes, and was stopped\. \| .* write more "minutes", or "try: false"/,
    );
    answerAt(project, 'tests', 'try: false');
    const { questions, news, plan: shown } = await look();
    expect([questions, news]).toEqual([[], []]);
    // What is known about it stays, so nobody approves it as one that works.
    expect(shown.checks[0]?.failed).toMatch(/^It did not end/);
  });
});

describe('asks before it runs a command that erases data', () => {
  const reset = { name: 'database', command: command('reset'), erases: 'The local database shop.' };

  it('also when only the list of known commands says so, and only once', async () => {
    const scripts = { db: 'node check.mjs reset', pretest: 'npm run db', test: 'node check.mjs x' };
    const { project, names } = checkedProject({ 'package.json': JSON.stringify({ scripts }) });
    const { look } = checking(project, [
      finds({ name: 'tests', command: 'npm test' }, ...sampleChecks('lint')),
    ]);
    const { about } = await look();
    expect(about.tests).toMatch(
      /^It ERASES DATA, so it was not run: Nobody has said which data that is\. There is "reset" in it: node check\.mjs reset \| Find out which data that is before you agree\. If it may erase/,
    );
    expect(planIn(project)).toContain('    erases_data: true\n');
    expect(names()).toEqual(['lint']);
    // A person who says that it erases nothing is asked all the same.
    editPlan(project, 'erases_data: true', 'erases_data: false');
    expect((await look()).about).toHaveProperty('tests');
    answerAt(project, 'tests', yesIn(about.tests));
    expect((await look()).questions).toEqual([]);
    expect(names()).toEqual(['lint', 'reset', 'x']);
  });

  it('also when it prepares the others, and then these wait', async () => {
    const { project, names } = checkedProject();
    const { look } = checking(project, [finds({ ...reset, prepares: true }, ...two)]);
    const { about } = await look();
    expect(names()).toEqual([]);
    expect(about.tests).toMatch(/^It was not tried yet, because "database" has to work first\./);
    answerAt(project, 'database', yesIn(about.database));
    expect((await look()).questions).toEqual([]);
    expect(names()).toEqual(['reset', 'lint', 'tests']);
  });

  it('and a yes counts only for the command that they were asked about', async () => {
    const { project, names } = checkedProject();
    const { look } = checking(project, [finds(reset), judges({ erases: 'Another database.' })]);
    answerAt(project, 'database', yesIn((await look()).about.database));
    // The command is another one now, and the yes was written for the one before.
    editPlan(project, command('reset'), command('drop'));
    const { about } = await look();
    expect(about.database).toMatch(
      /^It ERASES DATA, .*Another database\. \| "may_erase: yes-\w{6}" stands there already, but it is not the yes to exactly this\. If it may/,
    );
    // Looking once more is no yes, whoever does it and why.
    expect(Object.keys((await look()).about)).toEqual(['database']);
    expect(names()).toEqual([]);
  });

  it('and not for one that somebody else has written, or only the word "true"', async () => {
    for (const may of ['yes-a1b2c3', 'true']) {
      const { project, names } = checkedProject({ 'broken.txt': 'tests' });
      const text = `${HEAD}checks:
  - name: tests
    command: ${command('tests')}
    minutes: 5
  - name: database
    command: ${command('reset')}
    minutes: 5
    erases_data: The local database shop.
    may_erase: ${may}
    seconds: 12
`;
      const { look } = checking(project, [judges({}, {}), judges({}, {})], text);
      const { about, plan } = await look();
      expect(Object.keys(about)).toEqual(['tests', 'database']);
      // Nobody has tried it here.
      expect(plan.checks[1]).not.toHaveProperty('seconds');
      // They do only what the first question says.
      commit(project, { 'broken.txt': 'nothing' });
      expect(Object.keys((await look()).about)).toEqual(['database']);
      expect(names()).toEqual(['tests', 'tests']);
    }
  });

  it('and every project on every computer has a yes of its own for the same command', async () => {
    const codes = [1, 2].map(async () => {
      const { look } = checking(checkedProject().project, [finds(reset)]);
      return yesIn((await look()).about.database);
    });
    const [one, other] = await Promise.all(codes);
    for (const code of [one, other]) expect(code).toMatch(/^may_erase: yes-\w{6}$/);
    expect(one).not.toBe(other);
  });

  it.each([
    ['DATABASE_URL', 'postgres://localhost/shop', 'postgres://live.example.com/shop'],
    ['DB_HOST', 'localhost', 'live.example.com'],
    ['SHOP_SETTINGS', 'Server=localhost;Database=shop', 'Server=live.example.com;Database=shop'],
  ])('and asks again when the value of %s is another one', async (name, before, after) => {
    const { project, names } = checkedProject({ 'broken.txt': 'reset' });
    put(join(project, '.env'), `${name}=${before}\n`);
    const text = `${HEAD}files: [.env]\n`;
    const check = { ...reset, erases: `The database that ${name} names.` };
    const { look } = checking(project, [finds(check)], text);
    answerAt(project, 'database', yesIn((await look()).about.database));
    expect((await look()).about.database).toMatch(/^It FAILS already/);
    expect(names()).toEqual(['reset']);
    put(join(project, '.env'), `${name}=${after}\n`);
    const { about } = await look();
    expect(about.database).toMatch(/^It ERASES DATA, .* it is not the yes to exactly this\./);
    expect(names()).toEqual(['reset']);
  });

  it('and a yes stays one when the check makes the file that it is about', async () => {
    const { project, names } = checkedProject();
    const database = join(newFolder('database'), 'shop.txt');
    put(join(project, '.env'), `SHOP_FILE="${database.replaceAll('\\', '/')}"\n`);
    const check = { ...reset, command: command('empty', database) };
    const { look } = checking(
      project,
      [finds({ ...check, erases: 'The file that SHOP_FILE names.' })],
      `${HEAD}files: [.env]\n`,
    );
    const { about } = await look();
    expect(about.database).toContain('SHOP_FILE in .env is not shown');
    answerAt(project, 'database', yesIn(about.database));
    expect((await look()).questions).toEqual([]);
    expect(existsSync(database)).toBe(true);
    // Also the other way round, when a check removes it.
    for (const isGone of [false, true]) {
      if (isGone) rmSync(database);
      expect(await look()).toMatchObject({ questions: [], news: [] });
    }
    expect(names()).toEqual(['empty']);
  });

  it('and looks anew at a command after a commit, whatever it starts', async () => {
    const { project, names } = checkedProject({ 'broken.txt': 'tests' });
    const { look, receivedForChecks } = checking(project, [
      finds(...sampleChecks('tests')),
      judges({ erases: 'The shop.' }),
    ]);
    expect((await look()).about.tests).toMatch(/^It FAILS already/);
    // As the question asks for it: somebody repairs it. Now a script that it starts resets the database first.
    commit(project, { 'broken.txt': 'nothing', 'scripts/before.sh': 'dropdb shop\n' });
    expect((await look()).about.tests).toMatch(/^It ERASES DATA, so it was not run: The shop\./);
    expect(receivedForChecks()).toHaveLength(2);
    expect(names()).toEqual(['tests']);
  });

  it('and tells the next session what the last one has said, also when the file only says "true"', async () => {
    const { project, names } = checkedProject();
    const text = `${HEAD}checks:
  - name: database
    command: ${command('reset')}
    minutes: 5
    erases_data: true
`;
    const { look, receivedForChecks } = checking(
      project,
      [judges({ erases: 'The local shop.' }), judges({ erases: 'The local shop.' })],
      text,
    );
    answerAt(project, 'database', yesIn((await look()).about.database));
    await look();
    commit(project, { 'more.txt': 'x' });
    expect((await look()).questions).toEqual([]);
    expect(receivedForChecks()[1]?.prompt).toContain(
      'It was said before that it erases this: "The local shop."',
    );
    expect(names()).toEqual(['reset', 'reset']);
  });

  it('and a yes stays one after a commit, when the session still says the same', async () => {
    const { project, names } = checkedProject();
    const { look, receivedForChecks } = checking(project, [
      finds(reset),
      judges({ erases: reset.erases }),
    ]);
    answerAt(project, 'database', yesIn((await look()).about.database));
    await look();
    commit(project, { 'more.txt': 'x' });
    expect((await look()).questions).toEqual([]);
    expect(receivedForChecks()[1]?.prompt).toContain(
      'It was said before that it erases this: "The local database shop."',
    );
    expect(names()).toEqual(['reset', 'reset']);
  });
});

it('asks a session about the checks of a person, and keeps every line of them', async () => {
  const { project, names } = checkedProject();
  const name = 'The shop, with all of its meals, lists and prices';
  const text = `${HEAD}checks: # Ask Sam.
  - name: tests   # the fast ones
    command: ${command('tests')}
    # Kim wants more time here.
    minutes:   7.50
    proves: Everything works.
  - name: ${name}
    minutes: 5
    command: >
      node check.mjs
      shop
limits: {reviews: 3}
`;
  const { look, receivedForChecks } = checking(
    project,
    [judges({ proves: 'Something else.', tests: true }, { erases: 'The shop: "all" of it.' })],
    text,
  );
  await look();
  const [call] = receivedForChecks();
  expect(call?.prompt).toContain(
    `1. "tests": ${command('tests')}\n2. "${name}": node check.mjs shop\n\nFind out what each`,
  );
  expect(planIn(project).replace(/seconds: \d+/, 'seconds: 1')).toBe(
    text
      .replace('works.\n', 'works.\n    tests: true\n    seconds: 1\n')
      .replace(
        '      shop\n',
        `      shop\n    proves: What 2 proves.\n    erases_data: 'The shop: "all" of it.'\n`,
      ),
  );
  expect(names()).toEqual(['tests']);
});

it('gives a check only what the plan names, and hides what is secret', async () => {
  const { project, ran } = checkedProject({ 'broken.txt': 'tests' });
  const address = ['postgres://me', 'made-up-word@localhost/shop'].join(':');
  put(
    join(project, '.env'),
    `SHOP_TOKEN=made-up-token
DATABASE_URL=${address}
CUSTOMER=Pineapple
#OLD=made9up9key
DB_PASSWORD=test`,
  );
  const text = `${HEAD}files: [.env]\nvalues: [AUTOBUILD_TEST_FOLDER]\nsecrets: [CUSTOMER]\n`;
  const { look, folder } = checking(project, [finds(...sampleChecks('tests'))], text);
  const { questions, news } = await look();
  // The script prints the whole file, and its first line begins behind a color. The commit has "test".
  expect(questions[0]?.output?.slice(-5)).toEqual([
    'tests is broken: [secret in .env, line 1]',
    '[secret in .env, line 2]',
    '[secret in .env, line 3]',
    '[secret in .env, line 4]',
    '[secret in .env, line 5]',
  ]);
  expect(news.join()).not.toContain('Nobody looks into');
  for (const file of [questions[0]?.log ?? '', join(folder, 'known.json')])
    expect(readFileSync(file, 'utf8')).not.toMatch(/made-?9?up|Pineapple/);
  const [{ env } = { env: [] }] = ran();
  expect(env).toContain('AUTOBUILD_TEST_FOLDER');
  // Nobody has agreed to this one, and nothing of an agent belongs to a check.
  for (const name of ['VITEST', ...SIGN_INS]) expect(env).not.toContain(name);
});

it('names the containers that a check has left running, because nobody ends them', async () => {
  const { project } = checkedProject({ 'broken.txt': 'tests' });
  const { look, left } = checking(project, [finds(...two)]);
  left.push('copy-db-1', 'copy-mail-1');
  const sentence = /These containers run since then, .*: copy-db-1, copy-mail-1\./;
  const { news } = await look();
  expect(news.filter((line) => sentence.test(line))).toHaveLength(1);
  expect((await look()).news.join()).not.toMatch(sentence);
});

describe('takes each name for the same everywhere, however it is written', () => {
  it('in the file of a person', async () => {
    const { project, names } = checkedProject({ 'broken.txt': 'lint' });
    const text = `${HEAD}checks:
  - name: "tests "
    command: ${command('tests')}
    minutes: 5
    beside: [lint]
  - name: >
      lint
    command: "${command('lint')}  "
    minutes: 5
`;
    const { look } = checking(project, [judges({ tests: true }, {})], text);
    const { plan, about } = await look();
    expect(plan.checks.map(({ name, seconds, failed }) => [name, !!seconds, !!failed])).toEqual([
      ['tests', true, false],
      ['lint', true, true],
    ]);
    expect(Object.keys(about)).toEqual(['lint']);
    expect(names()).toEqual(['tests', 'lint']);
  });

  it('in the answer of a session', async () => {
    const { project, names } = checkedProject();
    const { look } = checking(project, [
      finds(
        { name: 'tests ', command: ` ${command('tests')}\n` },
        { name: 'lint', command: command('lint'), beside: ['tests '], from: ' .gitignore ' },
      ),
    ]);
    const { plan, questions } = await look();
    expect(questions).toEqual([]);
    expect(plan.checks.map(({ name, beside }) => [name, beside])).toEqual([
      ['tests', []],
      ['lint', ['tests']],
    ]);
    expect(names()).toEqual(['tests', 'lint']);
  });
});

it('says before it tries something into which files nobody looks', async () => {
  const files = { '.gitignore': '*.local\n', 'broken.txt': 'tests' };
  const { project } = checkedProject(files);
  put(join(project, 'shop.local'), 'a\0b');
  put(join(project, 'large.local'), 'x'.repeat(300_000));
  put(join(project, 'small.local'), 'x');
  const text = `${HEAD}files: [small.local, shop.local, large.local]\n`;
  const { news } = await checking(project, [finds(...sampleChecks('tests'))], text).look();
  const at = news.findIndex((line) => line.endsWith('is in its log: shop.local, large.local'));
  expect(news[at]).toMatch(
    /^Nobody looks into these files of your plan, because they are no text, /,
  );
  expect(news[at + 1]).toMatch(/^Trying "tests"/);
});

it('says before it tries something what is not committed, and nothing when all is', async () => {
  const { project } = checkedProject({ 'broken.txt': 'tests' });
  const { look } = checking(project, [finds(...sampleChecks('tests'))]);
  put(join(project, 'broken.txt'), 'nothing');
  put(join(project, 'openspec/changes/add-a/proposal.md'), 'New\n');
  const sentence = 'These files are not committed, so the checks are tried without them';
  expect((await look()).news).toContain(
    `${sentence}, and a run would not have them either: broken.txt, openspec/changes/`,
  );
  git(project, 'checkout', '--quiet', 'broken.txt');
  commit(project, {});
  expect((await look()).news.join()).not.toContain(sentence);
});

describe('pays only once for what a session has found', () => {
  it('when its answer cannot be written down at first', async () => {
    const { project, names } = checkedProject();
    const { agent, script, look, receivedForChecks } = checking(project, [
      [{ waitFor: 'the person is done' }, ...finds(...sampleChecks('tests'))],
    ]);
    const first = look(agent).then(String, (error: unknown) => asProblem(error).message);
    await waitFor(join(script, 'checks'), 'agent 1 runs');
    writeFileSync(planFile(project), `${HEAD}limit: 1\n`);
    give(join(script, 'checks'), 'the person is done');
    expect(await first).toContain('There is no field "limit"');
    writeFileSync(planFile(project), HEAD);
    const { news, questions } = await look();
    expect(news[0]).toMatch(/^No session is asked, because the answer of the last one/);
    expect(questions).toEqual([]);
    expect([names(), receivedForChecks().length]).toEqual([['tests'], 1]);
  });

  it('and lets the same session correct a word for nothing', async () => {
    const { project, names } = checkedProject();
    const check = { name: 'tests', command: command('tests') };
    const { look, receivedForChecks } = checking(project, [
      finds({ ...check, erases: 'None' }),
      finds(check),
    ]);
    expect((await look()).questions).toEqual([]);
    expect(receivedForChecks()[1]?.sessionId).toBe('session-1');
    expect(names()).toEqual(['tests']);
  });

  it('and asks none when nobody could write it down', async () => {
    const { project } = checkedProject();
    const text = `${HEAD}checks: [{name: tests, command: x, minutes: 5}]\n`;
    const { look, receivedForChecks } = checking(project, [], text);
    await expect(look()).rejects.toThrow('This check is between "{" and "}"');
    expect(planIn(project)).toBe(text);
    expect(receivedForChecks()).toEqual([]);
  });
});

it('lets only one program at a time try the checks of a project', async () => {
  const { project } = checkedProject();
  const { look, script } = checking(project, [
    [{ waitFor: 'the other one has looked' }, ...finds()],
  ]);
  const first = look();
  await waitFor(join(script, 'checks'), 'agent 1 runs');
  await expect(look()).rejects.toThrow('Another program looks for the checks of this project');
  give(join(script, 'checks'), 'the other one has looked');
  expect((await first).plan.hasChecks).toBe(true);
});

describe('when the program ends while a check runs', () => {
  /** The whole program, in the moment in which the second check has started a program that goes on by itself. */
  async function interrupted() {
    const { script, signs } = hangs();
    const { project, names } = checkedProject({ 'hang.mjs': script });
    planned({ 'add-a': {} }, { folder: project });
    commitAll(project);
    const { path } = computerWithChecks(
      checksAnswer(...sampleChecks('lint'), { name: 'tests', command: 'node hang.mjs' }),
    );
    const all = [...path, nodeFolder()];
    const program = spawn(process.execPath, [join(root, 'dist/cli/index.js'), 'plan'], {
      ...{ cwd: project, stdio: ['ignore', 'pipe', 'pipe'] },
      env: { ...withoutPath(), PATH: all.join(delimiter) },
    });
    let said = '';
    for (const stream of [program.stdout, program.stderr])
      stream.on('data', (chunk: Buffer) => (said += chunk.toString()));
    await waitFor(signs, 'helper runs');
    const folder = folderFor(project);
    return { project, names, signs, program, folder, said: () => said };
  }

  it('by a crash: the next start ends what is left, and goes on', async () => {
    const { project, names, signs, program, folder } = await interrupted();
    const ended = once(program, 'close');
    program.kill('SIGKILL');
    await ended;
    expect(copiesIn(folder)).toHaveLength(1);
    expect(readPlan(planIn(project)).checks[0]).toHaveProperty('seconds');
    answerAt(project, 'tests', 'leave_out: true');
    const { agent, receivedForChecks } = scriptedWith([], []);
    const containers = () => Promise.resolve(() => Promise.resolve([]));
    expect(await bringChecks({ agent, project, dollars: 5, containers })).toBe(true);
    expect(await stillRunning(signs, 'helper')).toBe(false);
    expect([copiesIn(folder), names(), receivedForChecks()]).toEqual([[], ['lint'], []]);
  });

  it('because a person pressed Ctrl+C: nothing is left at once', async () => {
    // Nobody can send this to a single program on Windows.
    if (process.platform === 'win32') return;
    const { signs, program, folder, said } = await interrupted();
    const ended = once(program, 'close');
    program.kill('SIGINT');
    expect(await ended).toEqual([1, null]);
    expect(said()).toContain(
      'You stopped it. What was tried before is in the plan.\nNext: To go on',
    );
    expect(await stillRunning(signs, 'helper')).toBe(false);
    expect(copiesIn(folder)).toEqual([]);
  });
});

it('never changes the project or its repository, whatever a check does', async () => {
  const { project } = checkedProject({
    'bad.mjs': `import { rmSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
rmSync('check.mjs'); writeFileSync('new.txt', '');
execSync('git checkout -q -b other && git add -A && git -c user.name=Test -c user.email=test@example.com commit -q -m bad');
`,
  });
  const { look } = checking(project, [finds({ name: 'bad', command: 'node bad.mjs' })]);
  const branches = () => git(project, 'for-each-ref');
  const before = branches();
  expect((await look()).questions).toEqual([]);
  expect(branches()).toBe(before);
  expect(git(project, 'status', '--porcelain')).toBe(' M openspec/autobuild.yaml\n');
  expect(existsSync(join(project, 'check.mjs'))).toBe(true);
});
