// The whole program for each scenario, as a person uses it in a terminal. The commands of the checks are real ones.
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  answerAt,
  checkedProject,
  command,
  commit,
  nodeFolder,
  sampleChecks,
  yesIn,
} from '../../test/checked.js';
import {
  commitAll,
  git,
  newFolder,
  photograph,
  programFolder,
  put,
  start,
} from '../../test/helpers.js';
import {
  checksAnswer,
  codeIn,
  computerWithChecks,
  editPlan,
  planFile,
  planIn,
  planned,
  type SampleCheck,
} from '../../test/planned.js';
import { runFolderOf } from '../run-folder/index.js';
import { codeOf, printsOf } from './approval.js';
import { readPlan } from './file.js';
import { approve, approvedPlan, type ShownPlan } from './index.js';

/** A project with one planned change, and a computer on which a session finds these checks in it. */
function withChecks(files: Record<string, string>, ...checks: SampleCheck[]) {
  const { project, ran, names } = checkedProject(files);
  planned({ 'add-a': {} }, { folder: project });
  // planned() has a .gitignore of its own.
  commit(project, { '.gitignore': '*.tmp\n.env\nnode_modules/\n' });
  const { path, receivedForChecks } = computerWithChecks(checksAnswer(...checks));
  const run = (...args: string[]) => start(project, args, [...path, nodeFolder()]);
  return { project, ran, names, run, receivedForChecks };
}

const copiesIn = (project: string) =>
  readdirSync(join(runFolderOf(project), 'checks')).filter((name) => name.startsWith('copy-'));

describe('Checks are found and tried', () => {
  it('All checks pass', async () => {
    const all = sampleChecks('install', 'lint', 'types', 'tests');
    const [install, lint = all[0], types, tests] = all;
    const { project, ran, names, run, receivedForChecks } = withChecks(
      { 'needs-install.txt': '' },
      // The session does not name them in the right order, and nothing works before the packages are there.
      ...[lint, types, tests, install].flatMap((one) => one ?? []),
    );
    const before = photograph(project);
    const { code, out, err } = await run('plan');
    expect({ code, err }).toEqual({ code: 0, err: '' });
    for (const name of ['lint', 'types', 'tests'])
      expect(out).toMatch(
        new RegExp(
          `^  ${name}: ${command(name)} \\(at most 30 minutes, took \\d+ seconds?\\)$`,
          'm',
        ),
      );
    const plan = readPlan(planIn(project));
    expect(plan.checks.map(({ name }) => name)).toEqual(['lint', 'types', 'tests', 'install']);
    for (const { seconds, failed } of plan.checks)
      expect([seconds, failed]).toEqual([expect.any(Number), undefined]);
    expect(receivedForChecks()).toMatchObject([{ readOnly: true, budget: 5 }]);

    // Each ran once, in a copy that is not there any more. Nothing in the project is different, apart from the plan.
    expect(names()).toEqual(['install', 'lint', 'types', 'tests']);
    const [folder = '', ...others] = new Set(ran().map((one) => one.folder));
    expect(others).toEqual([]);
    expect([existsSync(folder), copiesIn(project)]).toEqual([false, []]);
    const now = photograph(project);
    const changed = Object.keys(now).filter((path) => now[path] !== before[path]);
    expect(changed).toEqual([join(project, 'openspec'), planFile(project)]);

    // Now everything is known. So a second look runs nothing and asks nobody, and the plan can be approved.
    const again = await run('plan');
    expect(names()).toHaveLength(4);
    expect(receivedForChecks()).toHaveLength(1);
    expect((await run('approve', codeIn(again.out))).code).toBe(0);
    expect((await approvedPlan(project)).checks).toEqual(plan.checks);
  });

  it('A check already fails', async () => {
    const { project, names, run } = withChecks(
      { 'broken.txt': 'tests' },
      ...sampleChecks('lint', 'tests'),
    );
    const { code, out } = await run('plan');
    expect(code).toBe(0);
    // The person sees what went wrong, and what they can do.
    expect(out).toContain(`\n  tests: ${command('tests')}\n     It FAILS already, before anything`);
    expect(out).toContain('       | line 20\n       | tests is broken:\n');
    expect(out).toContain(
      'write "repair_first: true" at it. To do without it, write "leave_out: true"',
    );
    const [, log = ''] = /Everything that it printed is in (.+)$/m.exec(out) ?? [];
    expect(readFileSync(log, 'utf8')).toMatch(/^line 1\n/);
    expect(planIn(project)).toContain('    failed: It ended with code 7.\n');

    // Without a choice, nobody can approve the plan, also not with the right code.
    expect(codeIn(out)).toBe('none');
    const code6 = () => codeOf(printsOf(project, readPlan(planIn(project))));
    await expect(approve(project, code6())).rejects.toThrow(
      'The questions about the checks are still open: tests.',
    );

    // The choice is a part of the plan, and the run learns it.
    answerAt(project, 'tests', 'repair_first: true');
    const repaired = await run('plan');
    expect(repaired.out).toMatch(
      /^ {2}tests: .* FAILED after \d+ seconds?: It ended with code 7\. The run repairs it before the first change\)$/m,
    );
    expect((await run('approve', codeIn(repaired.out))).code).toBe(0);
    expect((await approvedPlan(project)).checks).toMatchObject([
      { name: 'lint', repairFirst: false },
      { name: 'tests', repairFirst: true, failed: 'It ended with code 7.' },
    ]);
    expect(names()).toEqual(['lint', 'tests']);

    editPlan(project, '    repair_first: true\n', '    leave_out: true\n');
    const without = await run('plan');
    expect(without.out).toContain(
      'Not proven, because "tests" is left out: What tests proves.\nYou have left out every command that tests this project, so nothing can be proven by tests.\n',
    );
    // There are tests, so nobody has to plan some.
    expect(without.out).not.toContain('add-tests');
    expect((await run('approve', codeIn(without.out))).code).toBe(0);
    expect((await approvedPlan(project)).checks.map(({ name }) => name)).toEqual(['lint']);
  });

  it('No tests at all', async () => {
    const { run, names } = withChecks({}, ...sampleChecks('lint'));
    const { out } = await run('plan');
    const sentence =
      'No command tests this project, so nothing can be proven by tests. Proposal: make a way to test the first step.';
    expect(out).toContain(`\n${sentence} Plan it with OpenSpec as a change`);
    expect(names()).toEqual(['lint']);
    // An agent reads the JSON and has to tell the person.
    const shown = JSON.parse((await run('plan', '--json')).out) as ShownPlan;
    expect(shown.notProven).toEqual([expect.stringContaining(sentence)]);
    expect(shown.questions).toEqual([]);
    expect(shown.approval.code).toMatch(/^\w{6}$/);
  });
});

describe('Commands that erase data need a yes', () => {
  const ADDRESS = ['postgres://me', 'made-up-word@localhost:5433/shop'].join(':');

  /** A file outside of the project stands for the database. */
  function withDatabase() {
    const database = join(newFolder('database'), 'shop.txt');
    put(database, 'all meals of the person');
    const all = withChecks({}, ...sampleChecks('tests'), {
      ...{ name: 'database', command: command('empty', database) },
      ...{ erases: 'The local database shop, which DATABASE_URL names.' },
      proves: 'The app works with a real database.',
    });
    put(join(all.project, '.env'), `DATABASE_URL=${ADDRESS}\n`);
    // The program only looks into a settings file that the person has named.
    put(planFile(all.project), 'version: 1\nbuilder: Claude Code\nfiles: [.env]\n');
    return { ...all, isFull: () => readFileSync(database, 'utf8') !== '' };
  }

  it('A database reset', async () => {
    const { project, names, run, isFull } = withDatabase();
    const { out } = await run('plan');
    expect(out).toContain(
      'It ERASES DATA, so it was not run: The local database shop, which DATABASE_URL names. DATABASE_URL in .env leads to postgres://localhost:5433/shop.\n     Next: If it may erase this now and in every run, write "may_erase: yes-',
    );
    expect(out).toMatch(/^ {2}database: .* ERASES DATA, NOT TRIED\)$/m);
    expect(out).not.toContain('made-up-word');
    expect(codeIn(out)).toBe('none');
    expect([names(), isFull()]).toEqual([['tests'], true]);

    answerAt(project, 'database', yesIn(out));
    const agreed = await run('plan');
    expect([names(), isFull()]).toEqual([['tests', 'empty'], false]);
    expect(agreed.out).toContain(
      'You allowed "database" in every run, although it erases data: The local database shop',
    );
    expect((await run('approve', codeIn(agreed.out))).code).toBe(0);
    expect((await approvedPlan(project)).checks).toMatchObject([
      { erasesData: false },
      { erasesData: true, seconds: expect.any(Number) as number },
    ]);
  });

  it('and not after the address is another one, also when the plan was approved before', async () => {
    const { project, run, isFull } = withDatabase();
    answerAt(project, 'database', yesIn((await run('plan')).out));
    const { out } = await run('plan');
    expect((await run('approve', codeIn(out))).code).toBe(0);
    expect((await approvedPlan(project)).checks).toHaveLength(2);
    put(join(project, '.env'), 'DATABASE_URL=postgres://live.example.com/shop\n');
    // Every run starts with this, and nobody has looked at the plan in between.
    await expect(approvedPlan(project)).rejects.toThrow(
      /^The plan was approved at .*, but since then there is a new question about its checks: tests, database\.$/,
    );
    expect(isFull()).toBe(false);
  });

  it('but a run that has its copy notices no later commit, and "copy" goes on with it', async () => {
    const { project, run } = withChecks({}, ...sampleChecks('tests'));
    const { out } = await run('plan');
    await run('approve', codeIn(out));
    expect((await run('copy')).out).toMatch(/^The run has its own copy now/);
    commit(project, { 'notes.txt': 'x' });
    const { code, out: again } = await run('copy');
    expect(code).toBe(0);
    expect(again).toContain('It does not have your newer commits');
    // For a new copy, the checks have to be tried with the newest commit.
    await run('clean');
    expect((await run('copy')).err).toContain('there is a new question about its checks: tests.');
  });

  it('The person says no', async () => {
    const { project, names, run, isFull } = withDatabase();
    await run('plan');
    // As an answer to the question. "leave_out: true" is read in the same way.
    answerAt(project, 'database', 'may_erase: false');
    const { out } = await run('plan');
    expect(out).toContain(
      'Not proven, because "database" is left out: The app works with a real database.',
    );
    expect(out).not.toContain('ERASES DATA');
    expect((await run('approve', codeIn(out))).code).toBe(0);
    expect((await approvedPlan(project)).checks.map(({ name }) => name)).toEqual(['tests']);
    expect([names(), isFull()]).toEqual([['tests'], true]);
  });
});

describe('What the person passes on stays hidden', () => {
  /** A check that prints every file of the person and fails, with what the person sees and where else it is. */
  async function failing(files: Record<string, string>, more: string, committed = {}) {
    const names = Object.keys(files);
    const all = withChecks(
      {
        'print.mjs': `import { readFileSync } from 'node:fs';
for (const name of ${JSON.stringify(names)}) console.log(name + ' has ' + readFileSync(name, 'utf8'));
const sent = readFileSync(${JSON.stringify(names[0])}, 'utf8').split('=').at(-1).trim();
const other = readFileSync(${JSON.stringify(names.at(-1))}, 'utf8').trim();
for (const encoding of ['latin1', 'utf16le']) process.stdout.write(Buffer.from(encoding + ' gives ' + other + '\\n', encoding));
console.log("expected 'x://me:" + other.slice(0, 7) + "…' to be another one");
console.log(JSON.stringify({ text: JSON.stringify({ sent }) }));
console.error('login with ' + sent + ' at postgres://me:' + encodeURIComponent(sent) + '@localhost failed');
process.exit(1);
`,
        ...committed,
      },
      { name: 'tests', command: 'node print.mjs' },
    );
    for (const [name, text] of Object.entries(files)) put(join(all.project, name), text);
    put(
      planFile(all.project),
      `version: 1\nbuilder: Claude Code\nfiles: [${names.join(', ')}]\n${more}`,
    );
    const { out } = await all.run('plan');
    const { out: json } = await all.run('plan', '--json');
    const [, log = ''] = /Everything that it printed is in (.+)$/m.exec(out) ?? [];
    const kept = ['known.json', `logs/${basename(log)}`].map((name) =>
      readFileSync(join(runFolderOf(all.project), 'checks', name), 'utf8'),
    );
    return {
      out,
      json,
      log: readFileSync(log, 'utf8'),
      everywhere: [out, json, ...kept].join('\n'),
    };
  }

  it('A failed check prints a password', async () => {
    const { out, json, log, everywhere } = await failing(
      // The name goes on behind the word, and the other one has no name at all.
      { '.env': 'PORT=1\nDB_PASSWORD_TEST=Kiwi!24\n', 'db_password.tmp': 'Käsebrötchen' },
      '',
    );
    expect(everywhere).not.toMatch(/Kiwi|!24|K.seb|sebr|tchen/);
    const shown = JSON.parse(json) as ShownPlan;
    for (const text of [out, log, shown.questions[0]?.output?.join('\n')]) {
      expect(text).toContain('db_password.tmp has [secret in db_password.tmp, line 1]\n');
      expect(text).toContain('{"text":"{\\"sent\\":\\"[secret in .env, line 2]\\"}"}\n');
      expect(text).toContain('login with [secret in .env, line 2] at postgres://me:[secret in');
      // Also when letters are lost in another encoding, or when a program cuts it.
      for (const how of ['latin1 gives ', 'utf16le gives ', "expected 'x://me:"])
        expect(text).toContain(`${how}[secret in db_password.tmp, line 1]`);
    }
  });

  it('A word that the code has too', async () => {
    const { out, log } = await failing({ '.env': 'DB_PASSWORD=test\n' }, '', {
      'src/shop.test.txt': 'DB_PASSWORD is not here',
    });
    for (const text of [out, log]) {
      expect(text).toContain(
        ['login with test at postgres://me', 'test@localhost failed'].join(':'),
      );
      // The commit has both words, but not together.
      expect(text).toContain('.env has [secret in .env, line 1]');
    }
  });

  it('A value named as a secret', async () => {
    const shop = 'Server=localhost;Database=shop;Password=test';
    const { project, run } = withChecks(
      {
        'print.mjs': `console.log('the mango, 417\\ncannot open ${shop}'); process.exit(1);\n`,
        'reset.mjs': '',
      },
      { name: 'tests', command: 'node print.mjs' },
      {
        ...{ name: 'database', command: 'node reset.mjs mango' },
        erases: 'The database mango, which DATABASE_URL names.',
      },
    );
    put(
      join(project, '.env'),
      // The last two begin alike.
      `CUSTOMER=mango\nDATABASE_URL=postgres://localhost:5433/mango\nDB_NAME=mango\nSHOP_DB=${shop}\nTEST_DB=${shop.replace('shop', 'shop_test')}\n`,
    );
    put(join(project, 'envrc.tmp'), 'export CODE=${CODE:-418}\n');
    // A name does not say what is in a file. This one has the same form.
    put(join(project, 'dev.vars.tmp'), 'PIN=417\n');
    put(
      planFile(project),
      'version: 1\nbuilder: Claude Code\nfiles: [.env, dev.vars.tmp, envrc.tmp]\nsecrets: [CUSTOMER, PIN, SHOP_DB, TEST_DB, CODE, TYPO]\n',
    );
    const { out } = await run('plan');
    expect(out).toContain(
      '       | the [secret CUSTOMER], [secret PIN]\n       | cannot open [secret SHOP_DB]\n',
    );
    expect(out).toContain('\nVariables that are never shown: CUSTOMER, PIN, SHOP_DB, TEST_DB\n');
    // Its value stands there in a form that not every program reads alike.
    expect(out).toContain('so look there yourself: CODE in envrc.tmp (line 1)\n');
    expect(out).toContain('so nothing is hidden for them: TYPO\n');
    expect(out).toContain(
      'It ERASES DATA, so it was not run: The database [secret CUSTOMER], which DATABASE_URL names. DATABASE_URL in .env leads to postgres://localhost:5433/[secret CUSTOMER].\n',
    );
    // Also after the yes, and for a program.
    answerAt(project, 'database', yesIn(out));
    const agreed = await run('plan');
    const { out: json } = await run('plan', '--json');
    expect(agreed.out).toContain('it erases data: The database [secret CUSTOMER], which');
    expect(json).toContain('The database [secret CUSTOMER], which');
    expect([out, agreed.out, json].join('\n')).not.toContain('mango');
  });
});

describe('tries the checks of a project in any language', () => {
  const CI = '.github/workflows/ci.yml';
  /** The files in which somebody finds the commands, and what a session says about them. */
  const projects: Record<string, { files: Record<string, string>; checks: SampleCheck[] }> = {
    JavaScript: {
      files: {
        'package.json': '{"scripts": {"lint": "eslint .", "test": "vitest run"}}\n',
        'package-lock.json': '{}\n',
      },
      checks: [
        { name: 'install', command: 'npm ci', from: 'package-lock.json', prepares: true },
        { name: 'lint', command: 'npm run lint', from: 'package.json' },
        { name: 'tests', command: 'npm test', from: 'package.json', beside: ['lint'] },
      ],
    },
    Python: {
      files: {
        'pyproject.toml': '[tool.ruff]\n',
        'docs/CONTRIBUTING.md': 'Run `ruff check .` and `python -m pytest -q`.\n',
      },
      checks: [
        { name: 'lint', command: 'ruff check .', from: 'pyproject.toml' },
        { name: 'tests', command: 'python -m pytest -q', from: 'docs/CONTRIBUTING.md' },
      ],
    },
    Go: {
      files: {
        'go.mod': 'module example.com/meals\n',
        [CI]: 'run: go vet ./... && go test ./...\n',
      },
      checks: [
        { name: 'vet', command: 'go vet ./...', from: CI },
        { name: 'tests', command: 'go test ./... -count=1', from: CI },
      ],
    },
  };

  it.each(Object.entries(projects))('%s', async (_, { files, checks }) => {
    const { project } = withChecks(files);
    const { path, receivedForChecks } = computerWithChecks(checksAnswer(...checks));
    // These stand for the tools of the language, so nobody needs them for this test.
    const calls = join(newFolder('calls'), 'calls.txt');
    const note = (tool: string) =>
      `import { appendFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(calls)}, [${JSON.stringify(tool)}, ...process.argv.slice(2)].join(' ') + '\\n');`;
    const tools = ['npm', 'ruff', 'python', 'go'].map((tool) => programFolder(tool, note(tool)));
    // First, because the real ones can be in the same folder as Git.
    const { code, out } = await start(project, ['plan'], [...tools, ...path]);
    expect(code).toBe(0);
    expect(readFileSync(calls, 'utf8').trimEnd().split('\n')).toEqual(
      checks.map(({ command }) => command),
    );
    expect(readPlan(planIn(project)).checks).toMatchObject(
      checks.map((check) => ({ ...check, seconds: expect.any(Number) as number })),
    );
    expect(codeIn(out)).toMatch(/^\w{6}$/);
    // It reads a copy of the whole project, and not only the documents.
    expect(receivedForChecks()[0]?.prompt).toContain('CONTRIBUTING.md');
  });
});

it('says what to do in a repository without a commit', async () => {
  const { project } = checkedProject();
  planned({ 'add-a': {} }, { folder: project });
  rmSync(join(project, '.git'), { recursive: true });
  git(project, 'init', '--quiet');
  const { run } = computerWithChecks();
  const { code, err } = await run(project, 'plan');
  expect(code).toBe(1);
  expect(err).toMatch(/has no commit yet, .*\nNext: Make the first commit with your files/);
});

it('tells a program what happened before a question or an error ended the same start', async () => {
  const { project, run } = withChecks({});
  writeFileSync(planFile(project), 'version: 1\nbuilder: Claude Code\nfiles: [.env]\n');
  commitAll(project);
  const { path } = computerWithChecks(checksAnswer(...sampleChecks('tests')));
  // The file that the plan names is not there, so nothing can be tried after the session.
  const { code, out } = await start(project, ['plan', '--json'], path);
  expect(code).toBe(1);
  expect(JSON.parse(out)).toMatchObject({
    version: 1,
    error: { message: expect.stringContaining('should get the file .env') as string },
    news: [
      'New in the plan: "add-a".',
      expect.stringMatching(/^Claude Code looks now/) as string,
      expect.stringMatching(/^The session reported 0\.10 dollars/) as string,
      expect.stringMatching(/^The checks are tried now/) as string,
    ],
  });
  const { out: early } = await run('plan', '--json', '--dollars', 'all');
  expect(JSON.parse(early)).not.toHaveProperty('news');
});
