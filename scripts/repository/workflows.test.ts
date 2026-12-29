// What only GitHub itself can show, such as a red mark on macOS, is tested here with the workflow files
// and GitHub's own parser. That the real GitHub does the same was not tried.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newFolder, put, root } from '../../test/helpers.js';
import { SYSTEMS, table } from './systems.ts';
import { project, script } from './testing/project.js';
import { evaluate, mistakesOf, read, textOf, type Job, type Step } from './testing/workflow.js';

const all = readdirSync(join(root, '.github/workflows'));
const checks = read('checks.yml');
const { private: search, check, result } = checks.jobs;
const steps = check?.steps ?? [];
const step = (name: string): Step => {
  const found = steps.find((one) => one.name === name);
  if (!found) throw new Error(`There is no step "${name}".`);
  return found;
};

/** The systems that an event of a workflow checks, worked out the way GitHub does it. */
function systemsOf(event: string, isPrivate: boolean): string[] {
  const started = all.map(read).filter(({ on }) => event in on);
  expect(started).toHaveLength(1);
  const [job] = Object.values(started[0]?.jobs ?? {});
  expect(job?.uses).toBe('./.github/workflows/checks.yml');
  const github = { event_name: event, event: { repository: { private: isPrivate } } };
  const inputs = { systems: evaluate(job?.with?.systems ?? '', { github }) };
  const { system = '' } = check?.strategy?.matrix ?? {};
  // toJSON of the list, because the parser gives a text for every expression.
  return JSON.parse(
    evaluate(system.replace(/fromJSON\((.+)\)/, 'toJSON(fromJSON($1))'), { inputs }),
  ) as string[];
}

describe('the form of the workflows', () => {
  it.each(all)('%s is what GitHub expects', async (name) => {
    expect(await mistakesOf(name)).toEqual([]);
  });

  it('and the parser would notice a mistake', async () => {
    const text = textOf('checks.yml');
    expect(await mistakesOf('checks.yml', text.replace('runs-on:', 'run-on:'))).not.toEqual([]);
    expect(await mistakesOf('checks.yml', text.replace('failure()', 'failed()'))).not.toEqual([]);
  });

  it('has only pinned steps of GitHub itself, and only the right to read', () => {
    for (const name of all) {
      const { permissions, jobs, on } = read(name);
      expect(permissions).toEqual({ contents: 'read' });
      // These two would run the code of a stranger with more rights.
      expect(Object.keys(on)).not.toEqual(
        expect.arrayContaining([expect.stringMatching(/_target|workflow_run/)]),
      );
      expect(textOf(name)).not.toMatch(/secrets|github\.token|GITHUB_TOKEN/);
      for (const job of Object.values(jobs)) {
        expect(job).not.toHaveProperty('permissions');
        for (const { uses } of [...(job.steps ?? []), { uses: job.uses }])
          if (uses)
            expect(uses).toMatch(
              /^(?:actions\/[\w-]+@[0-9a-f]{40}|\.\/\.github\/workflows\/checks\.yml)$/,
            );
      }
    }
    expect([
      ...textOf('checks.yml').matchAll(/uses: .+@[0-9a-f]{40} # v\d+\.\d+\.\d+\n/g),
    ]).toHaveLength(7);
  });

  it('never leaves the sign-in of GitHub in the folder with the code', () => {
    for (const { steps: list = [] } of Object.values(checks.jobs))
      for (const { uses, with: options } of list)
        if (uses?.startsWith('actions/checkout'))
          expect(options).toMatchObject({ 'persist-credentials': false });
  });
});

describe('Every change is checked on three systems', () => {
  it.each([
    ['push', 'private', ['Linux']],
    ['push', 'public', SYSTEMS],
    ['pull_request', 'private', SYSTEMS],
    ['pull_request', 'public', SYSTEMS],
    ['schedule', 'private', SYSTEMS],
    ['schedule', 'public', SYSTEMS],
    ['workflow_dispatch', 'private', SYSTEMS],
    ['workflow_dispatch', 'public', SYSTEMS],
  ])('a %s in a %s repository runs on %j', (event, visible, systems) => {
    expect(systemsOf(event, visible === 'private')).toEqual(systems);
  });

  it('starts the checks without a condition, and compares every word that decides about them', () => {
    // Whole, because each word that is added here could leave out a system or pass over a failure.
    const start = (name: string, systems: string) => ({
      name,
      uses: './.github/workflows/checks.yml',
      with: { systems },
    });
    expect(read('all-systems.yml').jobs).toEqual({
      checks: start('Checks', '["Windows", "macOS", "Linux"]'),
    });
    expect(read('push.yml').jobs).toEqual({
      push: start(
        'Push',
        '${{ github.event.repository.private && \'["Linux"]\' || \'["Windows", "macOS", "Linux"]\' }}',
      ),
    });
    expect(Object.keys(checks).sort()).toEqual([
      'defaults',
      'env',
      'jobs',
      'name',
      'on',
      'permissions',
    ]);
    expect(checks.env).toEqual({ OPENSPEC_TELEMETRY: '0' });
    const withoutSteps = (job: Job) =>
      Object.fromEntries(Object.entries(job).filter(([key]) => key !== 'steps'));
    expect(Object.keys(checks.jobs)).toEqual(['private', 'check', 'result']);
    expect(search && withoutSteps(search)).toEqual({
      name: 'Private things',
      'runs-on': 'ubuntu-latest',
      'timeout-minutes': 10,
    });
    expect(check && withoutSteps(check)).toEqual({
      name: '${{ matrix.system }}',
      strategy: { 'fail-fast': false, matrix: { system: '${{ fromJSON(inputs.systems) }}' } },
      'runs-on': check?.['runs-on'],
      'timeout-minutes': 45,
      outputs: check?.outputs,
      env: { SYSTEM: '${{ matrix.system }}' },
    });
    expect(result && withoutSteps(result)).toEqual({
      name: 'What was checked',
      needs: 'check',
      if: '${{ !cancelled() }}',
      'runs-on': 'ubuntu-latest',
      'timeout-minutes': 5,
    });
    for (const { steps: list = [] } of [search, result] as Job[])
      for (const one of list)
        expect(Object.keys(one)).not.toEqual(
          expect.arrayContaining([
            expect.stringMatching(
              /^(?:if|continue-on-error|shell|working-directory|timeout-minutes)$/,
            ),
          ]),
        );
  });

  it('runs once a week, for every branch, and for every file', () => {
    const { on } = read('all-systems.yml');
    expect(on.schedule).toEqual([
      { cron: expect.stringMatching(/^\d+ \d+ \* \* [0-6]$/) as string },
    ]);
    // A filter for branches or files would leave out checks, and nobody would see it.
    expect(on.pull_request).toBeNull();
    expect(read('push.yml').on.push).toBeNull();
  });

  it('Works on one system only', () => {
    // Each system has a check with its own name, on a test computer with that system.
    expect(check?.name).toBe('${{ matrix.system }}');
    const computers = SYSTEMS.map((system) =>
      evaluate(check?.['runs-on'] ?? '', { matrix: { system } }),
    );
    expect(computers).toEqual(['windows-latest', 'macos-latest', 'ubuntu-latest']);
    // One that fails does not stop the others, and no failure is passed over.
    expect(check?.strategy?.['fail-fast']).toBe(false);
    expect(checks.defaults).toEqual({ run: { shell: 'bash' } });
    // Compared as a whole. A few forbidden words would miss the next way to pass over a failure.
    expect(Object.keys(check ?? {}).sort()).toEqual([
      'env',
      'name',
      'outputs',
      'runs-on',
      'steps',
      'strategy',
      'timeout-minutes',
    ]);
    expect(
      Object.fromEntries(steps.flatMap(({ name, run }) => (run ? [[name, run.trim()]] : []))),
    ).toEqual({
      'Say that this system started': 'echo "$SYSTEM=started" >> "$GITHUB_OUTPUT"',
      'Get pnpm in the version that package.json names': 'corepack enable',
      'Install the packages': 'pnpm install --frozen-lockfile',
      'Run all checks': [
        'mkdir "$RUNNER_TEMP/output"',
        '{ pnpm format:check && pnpm check && pnpm specs; } 2>&1 | tee "$RUNNER_TEMP/output/checks.txt"',
      ].join('\n'),
      'Say that this system passed': 'echo "$SYSTEM=passed" >> "$GITHUB_OUTPUT"',
      'Search the output of a failure for private things':
        'node scripts/repository/search.ts --folder "$RUNNER_TEMP/output"',
    });
    const usual = ['name', 'id', 'uses', 'run', 'with', 'env'];
    for (const one of [...steps, ...(search?.steps ?? [])]) {
      const special = Object.keys(one).filter((key) => !usual.includes(key));
      const mayWait = one.name.includes(' of a failure');
      expect([one.name, special]).toEqual([one.name, mayWait ? ['if'] : []]);
    }
    // The rule for the main branch waits for each of them by name.
    const { main_branch: rule } = JSON.parse(
      readFileSync(join(root, '.github/repository.json'), 'utf8'),
    ) as {
      main_branch: {
        rules: { required_status_checks: { required_status_checks: { context: string }[] } };
      };
    };
    const caller = read('all-systems.yml').jobs.checks?.name ?? '';
    expect(
      rule.rules.required_status_checks.required_status_checks.map(({ context }) => context),
    ).toEqual([search?.name, ...SYSTEMS].map((name) => `${caller} / ${name ?? ''}`));
    // And the page of the run shows it.
    const { text, ok } = table({ Windows: 'passed', macOS: 'started', Linux: 'passed' }, 'failure');
    expect(ok).toBe(false);
    expect(text).toContain('| Windows | passed |\n| macOS | **failed** |\n| Linux | passed |');
  });

  it('A system was not checked', async () => {
    // GitHub counts a check that was left out as passed. So none may wait for another or have a condition.
    for (const job of [search, check]) {
      expect(job).not.toHaveProperty('needs');
      expect(job).not.toHaveProperty('if');
    }
    // Only a system that said so itself is shown as passed, whatever the result of all together is.
    for (const together of ['success', 'failure', 'cancelled', 'skipped', '']) {
      const { text, ok } = table({ Windows: 'passed', Linux: 'passed' }, together);
      expect(text).toContain('| macOS | **not checked** |');
      expect(text).toContain('Nobody knows if this works on macOS.');
      expect(ok).toBe(together === 'success');
    }
    // The outputs of the workflow: what a step did not write is empty.
    const said = (outputs: Record<string, Record<string, string>>) =>
      Object.fromEntries(
        Object.entries(check?.outputs ?? {}).map(([system, text]) => [
          system,
          evaluate(text, {
            steps: {
              passed: { outputs: {} },
              started: { outputs: {} },
              ...Object.fromEntries(
                Object.entries(outputs).map(([id, one]) => [id, { outputs: one }]),
              ),
            },
          }),
        ]),
      );
    expect(said({})).toEqual({ Windows: '', macOS: '', Linux: '' });
    expect(said({ started: { macOS: 'started' } })).toEqual({
      Windows: '',
      macOS: 'started',
      Linux: '',
    });
    expect(said({ started: { macOS: 'started' }, passed: { macOS: 'passed' } }).macOS).toBe(
      'passed',
    );
    // The step that says "passed" comes after all checks and has no condition.
    const names = steps.map(({ name }) => name);
    expect(names.indexOf('Say that this system passed')).toBe(names.indexOf('Run all checks') + 1);
    expect(step('Say that this system passed')).toMatchObject({
      run: 'echo "$SYSTEM=passed" >> "$GITHUB_OUTPUT"',
    });
    // The page is shown also after a failure, by the program that the workflow starts.
    expect(evaluate(result?.if ?? '', {}, true)).toBe('true');
    const [last] = result?.steps?.slice(-1) ?? [];
    expect(last).toMatchObject({
      run: 'node scripts/repository/systems.ts',
      env: { SAID: '${{ toJSON(needs.check.outputs) }}', RESULT: '${{ needs.check.result }}' },
    });
    const page = join(newFolder(), 'page.md');
    const { code, out } = await script(project(), 'systems.ts', [], {
      env: { SAID: '{"Linux":"passed"}', RESULT: 'failure', GITHUB_STEP_SUMMARY: page },
    });
    expect(code).toBe(1);
    expect(readFileSync(page, 'utf8')).toBe(out.trimEnd() + '\n');
    expect(out).toContain(
      '| Windows | **not checked** |\n| macOS | **not checked** |\n| Linux | passed |',
    );
  });

  it('keeps the output of a failure only after it was searched', async () => {
    const [look, keep] = [
      step('Search the output of a failure for private things'),
      step('Keep the output of a failure'),
    ];
    expect(steps.indexOf(keep)).toBe(steps.indexOf(look) + 1);
    const wants = (one: Step, failed: boolean, outcomes: { checks?: string; search?: string }) =>
      evaluate(
        one.if ?? '',
        {
          steps: {
            checks: { outcome: outcomes.checks ?? '' },
            search: { outcome: outcomes.search ?? '' },
          },
        },
        failed,
      ) === 'true';
    expect(wants(look, true, { checks: 'failure' })).toBe(true);
    expect(wants(look, true, { checks: 'skipped' })).toBe(false);
    expect(wants(look, false, { checks: 'success' })).toBe(false);
    expect(wants(keep, true, { search: 'success' })).toBe(true);
    for (const search of ['failure', 'skipped', 'cancelled', ''])
      expect(wants(keep, true, { search })).toBe(false);
    expect(keep.with?.path).toBe('${{ runner.temp }}/output');

    // The same search, started the way the workflow does it.
    const [, name = '', folder] =
      /^node scripts\/repository\/(\S+) (--folder) "\$RUNNER_TEMP\/output"$/.exec(look.run ?? '') ??
      [];
    const output = newFolder('output');
    put(
      join(output, 'checks.txt'),
      `at ${['', 'Users', 'runner', 'work', 'x.ts'].join('/')}\nFAIL x\n`,
    );
    const copy = project({ names: null });
    expect((await script(copy, name, [folder ?? '', output])).code).toBe(0);
    put(join(output, 'more/log.txt'), ['ghp', 'aB3dE5gH7jK9'.repeat(3)].join('_'));
    const { code, err } = await script(copy, name, [folder ?? '', output]);
    expect(code).toBe(1);
    expect(err).toContain('more/log.txt, line 1: a key of GitHub (ghp_…)');
    expect(err).toContain('not kept as a download');
  });

  it('starts every search with the whole history', () => {
    const [get, , run] = search?.steps ?? [];
    expect(get?.with).toMatchObject({ 'fetch-depth': 0 });
    expect(run?.run).toBe('node scripts/repository/search.ts --general');
  });
});
