// What only GitHub itself can show, such as a red mark on macOS, is tested here with the workflow files
// and GitHub's own parser. That the real GitHub does the same was not tried.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newFolder, put, root } from '../../test/helpers.js';
import { SYSTEMS, table } from './systems.ts';
import { project, script } from './testing/project.js';
import { evaluate, mistakesOf, read, textOf, type Step } from './testing/workflow.js';

const all = readdirSync(join(root, '.github/workflows'));
const checks = read('checks.yml');
const { private: search, check, website, result } = checks.jobs;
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

  it('has only pinned steps of GitHub itself, and only one job may do more than read', () => {
    for (const name of all) {
      const { permissions, jobs, on } = read(name);
      expect(permissions).toEqual({ contents: 'read' });
      // These two would run the code of a stranger with more rights.
      expect(Object.keys(on)).not.toEqual(
        expect.arrayContaining([expect.stringMatching(/_target|workflow_run/)]),
      );
      expect(textOf(name)).not.toMatch(/secrets|github\.token|GITHUB_TOKEN/);
      for (const [id, job] of Object.entries(jobs)) {
        if (id === 'publish') {
          // It may change the website, so nothing of ours runs in it, and no package.
          expect(job).toMatchObject({ permissions: { pages: 'write', 'id-token': 'write' } });
          const used = (job.steps ?? []).flatMap(({ uses }) => uses?.replace(/@.*/, '') ?? []);
          expect(used).toEqual(['actions/deploy-pages']);
        } else expect(job).not.toHaveProperty('permissions');
        for (const { uses } of [...(job.steps ?? []), { uses: job.uses }])
          if (uses)
            expect(uses).toMatch(
              /^(?:actions\/[\w-]+@[0-9a-f]{40}|\.\/\.github\/workflows\/checks\.yml)$/,
            );
      }
    }
    expect([
      ...(textOf('checks.yml') + textOf('push.yml')).matchAll(
        /uses: .+@[0-9a-f]{40} # v\d+\.\d+\.\d+\n/g,
      ),
    ]).toHaveLength(12);
  });

  it('never leaves the sign-in of GitHub in the folder with the code', () => {
    for (const { steps: list = [] } of Object.values(checks.jobs))
      for (const { uses, with: options } of list)
        if (uses?.startsWith('actions/checkout'))
          expect(options).toMatchObject({ 'persist-credentials': false });
  });
});

const CHECKOUT = 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1';
const NODE = {
  uses: 'actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce',
  with: { 'node-version': '22.20.0', 'package-manager-cache': false },
};
const PNPM = { COREPACK_ENABLE_DOWNLOAD_PROMPT: '0' };

// Word for word, and nothing less. Each word in these files can leave out a system, check another state
// than the proposed one, or pass over a failure. A list of what matters forgot something each time.
it('the workflows say exactly this', () => {
  const start = (name: string, options: Record<string, string>) => ({
    name,
    uses: './.github/workflows/checks.yml',
    with: options,
  });
  expect(read('all-systems.yml')).toEqual({
    name: 'All systems',
    on: { pull_request: null, schedule: [{ cron: '17 4 * * 1' }], workflow_dispatch: null },
    permissions: { contents: 'read' },
    concurrency: {
      group: 'all-systems-${{ github.event_name }}-${{ github.ref }}',
      'cancel-in-progress': "${{ github.event_name == 'pull_request' }}",
    },
    jobs: { checks: start('Checks', { systems: '["Windows", "macOS", "Linux"]' }) },
  });
  expect(read('push.yml')).toEqual({
    name: 'Push',
    on: { push: null },
    permissions: { contents: 'read' },
    jobs: {
      push: start('Push', {
        systems:
          '${{ github.event.repository.private && \'["Linux"]\' || \'["Windows", "macOS", "Linux"]\' }}',
        since: "${{ github.ref == 'refs/heads/main' && github.event.before || '' }}",
      }),
      publish: {
        name: 'Publish the website',
        needs: 'push',
        if: "${{ github.ref == 'refs/heads/main' && !github.event.repository.fork }}",
        'runs-on': 'ubuntu-latest',
        'timeout-minutes': 15,
        permissions: { pages: 'write', 'id-token': 'write' },
        environment: { name: 'github-pages', url: '${{ steps.publish.outputs.page_url }}' },
        concurrency: { group: 'website' },
        defaults: { run: { shell: 'bash' } },
        steps: [
          {
            name: 'See if this is still the newest state',
            id: 'newest',
            run: [
              'newest=$(git ls-remote "$GITHUB_SERVER_URL/$GITHUB_REPOSITORY" "$GITHUB_REF" | cut -f1)',
              'if [ "$newest" = "$GITHUB_SHA" ]; then echo "is=yes"; else echo "is=no"; fi | tee -a "$GITHUB_OUTPUT"',
              '',
            ].join('\n'),
          },
          {
            name: 'Publish the pages that were checked',
            id: 'publish',
            if: "${{ steps.newest.outputs.is == 'yes' }}",
            uses: 'actions/deploy-pages@368f82528645a54fb793d4d04e342629a3f51346',
          },
        ],
      },
    },
  });
  expect(read('checks.yml')).toEqual({
    name: 'Checks',
    on: {
      workflow_call: {
        inputs: {
          systems: {
            description: 'The systems to check, as a JSON list',
            required: true,
            type: 'string',
          },
          since: {
            description: 'The commit before a push to the main branch, to search only what is new',
            default: '',
            type: 'string',
          },
        },
      },
    },
    permissions: { contents: 'read' },
    defaults: { run: { shell: 'bash' } },
    env: { OPENSPEC_TELEMETRY: '0' },
    jobs: {
      private: {
        name: 'Private things',
        'runs-on': 'ubuntu-latest',
        'timeout-minutes': 10,
        steps: [
          {
            name: 'Get the files and the whole history',
            uses: CHECKOUT,
            with: { 'fetch-depth': 0, 'persist-credentials': false },
          },
          { name: 'Get Node', ...NODE },
          {
            name: 'Search for keys, mail addresses and home folders',
            run: 'node scripts/repository/search.ts --general --since "$SINCE"',
            env: { SINCE: '${{ inputs.since }}' },
          },
        ],
      },
      check: {
        name: '${{ matrix.system }}',
        strategy: { 'fail-fast': false, matrix: { system: '${{ fromJSON(inputs.systems) }}' } },
        'runs-on':
          "${{ matrix.system == 'Windows' && 'windows-latest' || matrix.system == 'macOS' && 'macos-latest' || 'ubuntu-latest' }}",
        'timeout-minutes': 45,
        outputs: Object.fromEntries(
          SYSTEMS.map((system) => [
            system,
            `\${{ steps.passed.outputs.${system} || steps.started.outputs.${system} }}`,
          ]),
        ),
        env: { SYSTEM: '${{ matrix.system }}' },
        steps: [
          {
            name: 'Say that this system started',
            id: 'started',
            run: 'echo "$SYSTEM=started" >> "$GITHUB_OUTPUT"',
          },
          { name: 'Get the files', uses: CHECKOUT, with: { 'persist-credentials': false } },
          { name: 'Get the oldest Node that is supported', ...NODE },
          {
            name: 'Get pnpm in the version that package.json names',
            run: 'corepack enable',
            env: PNPM,
          },
          { name: 'Install the packages', run: 'pnpm install --frozen-lockfile', env: PNPM },
          {
            name: 'Run all checks',
            id: 'checks',
            run: [
              'mkdir "$RUNNER_TEMP/output"',
              '{ pnpm format:check && pnpm check && pnpm specs; } 2>&1 | tee "$RUNNER_TEMP/output/checks.txt"',
              '',
            ].join('\n'),
          },
          {
            name: 'Say that this system passed',
            id: 'passed',
            run: 'echo "$SYSTEM=passed" >> "$GITHUB_OUTPUT"',
          },
          {
            name: 'Search the output of a failure for private things',
            id: 'search',
            if: "${{ failure() && steps.checks.outcome == 'failure' }}",
            run: 'node scripts/repository/search.ts --folder "$RUNNER_TEMP/output"',
          },
          {
            name: 'Keep the output of a failure',
            if: "${{ failure() && steps.search.outcome == 'success' }}",
            uses: 'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9',
            with: {
              name: 'Output of ${{ matrix.system }}',
              path: '${{ runner.temp }}/output',
              'if-no-files-found': 'error',
              'retention-days': 14,
            },
          },
        ],
      },
      website: {
        name: 'Website',
        'runs-on': 'ubuntu-latest',
        'timeout-minutes': 15,
        steps: [
          { name: 'Get the files', uses: CHECKOUT, with: { 'persist-credentials': false } },
          { name: 'Get Node', ...NODE },
          {
            name: 'Get pnpm in the version that package.json names',
            run: 'corepack enable',
            env: PNPM,
          },
          { name: 'Install the packages', run: 'pnpm install --frozen-lockfile', env: PNPM },
          { name: 'Check and build the website', run: 'pnpm --filter ./site check' },
          {
            name: 'Search the finished pages for private things',
            run: 'node scripts/repository/search.ts --folder site/dist',
          },
          {
            name: 'Keep the finished pages',
            uses: 'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9',
            with: {
              name: 'Website',
              path: 'site/dist',
              'if-no-files-found': 'error',
              'retention-days': 14,
            },
          },
          {
            name: 'Keep the finished pages for publishing',
            uses: 'actions/upload-pages-artifact@184611a949513b20f61dfa428290541c8711cfdf',
            with: { path: 'site/dist' },
          },
        ],
      },
      result: {
        name: 'What was checked',
        needs: 'check',
        if: '${{ !cancelled() }}',
        'runs-on': 'ubuntu-latest',
        'timeout-minutes': 5,
        steps: [
          { name: 'Get the files', uses: CHECKOUT, with: { 'persist-credentials': false } },
          { name: 'Get Node', ...NODE },
          {
            name: 'Show each system',
            run: 'node scripts/repository/systems.ts',
            env: {
              SAID: '${{ toJSON(needs.check.outputs) }}',
              RESULT: '${{ needs.check.result }}',
            },
          },
        ],
      },
    },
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
    for (const job of [search, check, website]) {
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
    expect(err).toContain('more/log.txt, line 1: a key (ghp_…)');
    expect(err).toContain('not kept as a download');
  });

  // "Publishing follows the checks", and there "A mistake in a page" and "Looking at it before".
  it('publishes the website only from the main branch, and only what has passed', () => {
    const { push, publish } = read('push.yml').jobs;
    expect(publish).toMatchObject({ needs: 'push' });
    const publishes = (ref: string, fork: boolean, failed = false) =>
      evaluate(publish?.if ?? '', { github: { ref, event: { repository: { fork } } } }, failed);
    expect(publishes('refs/heads/main', false)).toBe('true');
    expect(publishes('refs/heads/work', false)).toBe('false');
    expect(publishes('refs/heads/main', true)).toBe('false');
    // Without such a word in the condition, GitHub leaves a job out when one that it needs has failed.
    expect(publish?.if).not.toMatch(/always|failure|cancelled/);
    // The pages come out of the checks, and nothing else gives any.
    expect(push?.uses).toBe('./.github/workflows/checks.yml');
    const names = (website?.steps ?? []).map(({ name }) => name);
    expect(names.slice(-3)).toEqual([
      'Search the finished pages for private things',
      'Keep the finished pages',
      'Keep the finished pages for publishing',
    ]);
  });

  it('starts every search with the whole history', () => {
    const [get, , run] = search?.steps ?? [];
    expect(get?.with).toMatchObject({ 'fetch-depth': 0 });
    expect(run?.run).toBe('node scripts/repository/search.ts --general --since "$SINCE"');
    // Only a push to the main branch says what was there before it.
    const since = read('push.yml').jobs.push?.with?.since ?? '';
    const after = (ref: string) => evaluate(since, { github: { ref, event: { before: 'abc' } } });
    expect(after('refs/heads/main')).toBe('abc');
    expect(after('refs/heads/work')).toBe('');
  });
});
