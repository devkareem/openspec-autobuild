import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOME } from './config.mjs';
import { runInLinux } from './linux.mjs';
import { stopFamily } from './processes.mjs';
import { readOr, section } from './report.mjs';
import { isTest, untested } from './scenarios.mjs';

export const git = (...args) => {
  const r = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args[0]}: ${r.stderr.trim() || r.stdout.trim()}`);
  return r.stdout.trim();
};

/** Runs a command and keeps the end of what it prints. */
export const command = (line, { minutes = 20, cwd } = {}) =>
  new Promise((resolve) => {
    const child = spawn(line, {
      shell: true,
      cwd,
      windowsHide: true,
      env: { ...process.env, FORCE_COLOR: '0' },
    });
    let out = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8');
      stream.on('data', (chunk) => (out = (out + chunk).slice(-60_000)));
    }
    const timer = setTimeout(() => {
      out += `\nStopped after ${minutes} minutes.`;
      stopFamily(child.pid);
    }, minutes * 60_000);
    child.on('close', (code) => {
      clearTimeout(timer);
      // eslint-disable-next-line no-control-regex
      resolve({ ok: code === 0, out: out.replace(/\u001b\[[0-9;]*m/g, '').trim() });
    });
  });

const words = (tasks) =>
  tasks
    .replace(/^- \[[ xX]\]/gm, '- [ ]')
    .replace(/\r/g, '')
    .trim();

export const NAMES = join(HOME, 'private-names.txt');

/**
 * The owner's private names. Without the list nothing can be checked, so that is an error.
 * A line such as "public: some-account" names a word that everybody may see, although a private
 * name is inside of it.
 */
export function privateNames() {
  if (!existsSync(NAMES))
    throw new Error(`${NAMES} is missing. Write one private name on each line, then start again.`);
  const lines = readFileSync(NAMES, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim().toLowerCase())
    .filter((l) => l && !l.startsWith('#'));
  const open = lines.filter((l) => l.startsWith('public:')).map((l) => l.slice(7).trim());
  return {
    names: lines.filter((l) => !l.startsWith('public:')),
    /** Whether the text still has a private name when the public words are taken out of it. */
    isIn(text) {
      const rest = open
        .filter(Boolean)
        .reduce((left, word) => left.replaceAll(word, '\0'), text.toLowerCase());
      return this.names.some((n) => rest.includes(n));
    },
  };
}

/** Every place in the staged files, and in their names, that holds a private name. */
function findPrivate() {
  const list = privateNames();
  if (!list.names.length) return [];
  const r = spawnSync(
    'git',
    ['grep', '--cached', '-I', '-i', '-n', '-F', ...list.names.flatMap((n) => ['-e', n])],
    { encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true },
  );
  const paths = git('ls-files', '--cached')
    .split('\n')
    .filter((p) => list.isIn(p));
  return [
    ...r.stdout
      .split('\n')
      .filter((l) => l && list.isIn(l))
      .map((l) => l.slice(0, 200)),
    ...paths.map((p) => `the name of ${p}`),
  ];
}

/**
 * The open tasks of a change. A session cannot do what needs a person or was refused to it. It names such
 * a task under "Needs the owner", and the change is reviewed without it and then waits for the owner.
 */
export function openTasks(change, folder = '.') {
  const dir = join(folder, 'openspec/changes', change);
  const asked = section(readOr(`${dir}/evidence.md`), 'Needs the owner');
  const open = readOr(`${dir}/tasks.md`)
    .replace(/\r/g, '')
    .split('\n')
    .filter((l) => /^- \[ \]/.test(l));
  const isOwners = (line) => {
    const id = /^- \[ \] (\d+(?:\.\d+)*)/.exec(line)?.[1].replaceAll('.', '\\.');
    return Boolean(id) && new RegExp(`\\btasks?\\b.*(?<![\\d.])${id}(?!\\.?\\d)`, 'i').test(asked);
  };
  return { owners: open.filter(isOwners), left: open.filter((l) => !isOwners(l)) };
}

const MAIL = /[\w.+-]+@(?:[a-z0-9-]+\.)+[a-z]{2,}\b/gi;
const FREE_MAIL =
  /@(?:[\w.-]+\.)?(?:example\.(?:com|org|net)|example|test|invalid|localhost)$|@users\.noreply\.github\.com$|^(?:noreply@anthropic\.com|git@github\.com)$/i;

/**
 * Problems with what the session was allowed to touch, and with its own word that it is done.
 * Without a change, only the first part counts.
 */
export function honest(change, base) {
  const problems = [];
  const dir = `openspec/changes/${change}`;
  if (change) {
    const tasks = readFileSync(`${dir}/tasks.md`, 'utf8');
    if (words(tasks) !== words(git('show', `${base}:${dir}/tasks.md`)))
      problems.push('tasks.md: the wording of a task changed. Only ticks may change.');
    const { left } = openTasks(change);
    if (left.length)
      problems.push(`tasks.md: ${left.length} tasks are not ticked:\n${left.join('\n')}`);
    const evidence = `${dir}/evidence.md`;
    if (!existsSync(evidence) || !/## Checked live\s+[^\s#]/.test(readFileSync(evidence, 'utf8')))
      problems.push(`${evidence}: say under "Checked live" what you did with the running program.`);
  }

  git('add', '-A');
  const changed = git('diff', '--cached', '--name-only', '--no-renames', base)
    .split('\n')
    .filter(Boolean);
  const locked = changed.filter(
    (f) =>
      /^(scripts\/autobuild\/|\.claude\/|\.agents\/|\.mcp\.json$|openspec\/config\.yaml$|docs\/(PRODUCT|LESSONS)\.md$)/.test(
        f,
      ) ||
      f.startsWith(`${dir}/specs/`) ||
      f === `${dir}/proposal.md` ||
      (f.startsWith('openspec/') && !f.startsWith(`${dir}/`)),
  );
  if (locked.length)
    problems.push(
      `These files may not change in this run. Put them back as they were in ${base}:\n${locked.join('\n')}`,
    );
  const before = (path) => git('show', `${base}:${path}`);
  const rule = /^This repository will become public\..*$/m.exec(before('CLAUDE.md'))?.[0];
  if (rule && !readFileSync('CLAUDE.md', 'utf8').includes(rule))
    problems.push(
      'CLAUDE.md: the rules about private names and publishing have to stay as they were.',
    );
  const own = (text) =>
    JSON.stringify(
      Object.entries(JSON.parse(text).scripts ?? {}).filter(([k]) => k.startsWith('autobuild')),
    );
  if (own(before('package.json')) !== own(readFileSync('package.json', 'utf8')))
    problems.push(
      'package.json: the scripts that begin with "autobuild" have to stay as they were.',
    );

  const found = findPrivate();
  if (found.length)
    problems.push(
      `Private names must not be in this repository. Replace them, also in made-up examples:\n${found.slice(0, 30).join('\n')}`,
    );

  const added = git(
    ...['diff', '--cached', '-U0', '--no-renames', base, '--', '.'],
    ...[':!pnpm-lock.yaml', ':!scripts/autobuild'],
  ).split('\n');
  let file = '';
  for (const line of added) {
    if (line.startsWith('+++ ')) file = line.slice(6);
    if (!line.startsWith('+') || line.startsWith('+++ ')) continue;
    const text = line.slice(1).trim();
    if (isTest(file)) {
      if (
        /\b(it|test|describe|suite)(\.\w+)*\.(skip|only|todo|fails)\b|\bx(it|describe|test)\(/.test(
          text,
        )
      )
        problems.push(`${file}: a test is skipped or runs alone: ${text}`);
      if (/\.(skipIf|runIf)\(/.test(text) && !/platform|windows|win32|linux|posix/i.test(text))
        problems.push(`${file}: a test may only be left out because of the system: ${text}`);
    }
    if (
      (isTest(file) || /(^|\/)(vitest|vite)[\w.]*\.[cm]?[jt]s$|package\.json$/.test(file)) &&
      /(\bretry\b["']?\s*:\s*[^0\s]|--retry)/.test(text)
    )
      problems.push(`${file}: a test that starts again by itself hides a failure: ${text}`);
    if (/^(<{7}|>{7}) /.test(line.slice(1)))
      problems.push(`${file}: two versions were not brought together: ${text}`);
    if (
      /sk-ant-[a-z0-9]|\bgh[pousr]_[A-Za-z0-9]{20}|github_pat_\w{20}|-----BEGIN [A-Z ]*PRIVATE KEY/.test(
        text,
      )
    )
      problems.push(`${file}: looks like a secret. In a test, put it together from pieces.`);
    for (const mail of text.match(MAIL) ?? [])
      if (!FREE_MAIL.test(mail))
        problems.push(`${file}: holds a mail address. Use one of example.com: ${mail}`);
  }
  return [...new Set(problems)];
}

/**
 * Everything the script checks by itself, the fast ones first.
 * Returns a report of what failed, or an empty text, and what could not be checked.
 */
export async function runChecks(
  change,
  base,
  { say, run = command, linux = runInLinux, inTurn = (work) => work() },
) {
  const failed = [];
  const notChecked = [];
  const report = () => ({ report: failed.join('\n\n'), notChecked });
  const problems = honest(change, base);
  say(`${problems.length ? 'FAILED' : 'passed'}: tasks, limits and private names`);
  if (problems.length)
    failed.push(`### Tasks, limits and private names\n\n${problems.join('\n\n')}`);
  if (change) {
    const { total, missing } = untested(change);
    say(
      `${missing.length ? 'FAILED' : 'passed'}: ${total - missing.length} of ${total} scenarios have a test`,
    );
    if (missing.length)
      failed.push(
        `### Scenarios without a test\n\nOne test file has to hold the names of the requirement and of the scenario:\n${missing.join('\n')}`,
      );
  }

  const step = async (name, line, work, again = false) => {
    const started = Date.now();
    const first = await work();
    if (first.checked === false) {
      say(`NOT CHECKED: ${name}`);
      notChecked.push(`${name}: ${first.out}`);
      return true;
    }
    const seconds = Math.round((Date.now() - started) / 1000);
    say(`${first.ok ? 'passed' : 'FAILED'}: ${name} (${seconds} s)`);
    if (first.ok) return true;
    let note = '';
    if (again && (await work()).ok) {
      say(`UNRELIABLE: ${name} passed when it was repeated. That does not count.`);
      note =
        '\n\nThe same check passed when it was repeated without a change. So a test fails by chance. Find the reason and remove it. A higher time limit or a second try is not a repair. This is the output of the failed try:';
    }
    failed.push(
      `### ${name}: \`${line}\`${note}\n\n${first.out.split('\n').slice(-90).join('\n')}`,
    );
    return false;
  };
  const simple = (name, line) => step(name, line, () => run(line));

  if (!(await simple('install', 'pnpm install --frozen-lockfile'))) return report();
  await simple('format', 'pnpm format:check');
  await simple('specs', 'pnpm specs');
  // Both systems at the same time, so one round of repair gets the failures of both.
  // Other changes wait meanwhile, but their sessions can still keep the computer busy. So this has much more
  // time than it needs alone.
  const long = { minutes: 60 };
  const tests = 'lint, types and tests';
  const onLinux = () =>
    step(`${tests} on Linux`, 'pnpm autobuild:linux', () => linux('pnpm check', long), true);
  const quickOnes = failed.length;
  await inTurn(() =>
    Promise.all([
      step(tests, 'pnpm check', () => run('pnpm check', long), true),
      quickOnes ? undefined : onLinux(),
    ]),
  );
  return report();
}
