// GitHub is played by testing/gh.ts. Its answers have the form of GitHub's documents and were not
// recorded from a real account.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  branchesOf,
  connected,
  finished,
  PlayedGitHub,
  project,
  settingsOf,
} from './testing/project.js';

describe('Settings can be compared', () => {
  it('says that everything is the same, and asks nothing', async () => {
    const { folder, gitHub } = await finished();
    const { length } = gitHub.changes;
    const { code, out } = await gitHub.setUp(folder);
    expect(code).toBe(0);
    expect(out).toContain('The settings on GitHub are the same as in .github/repository.json.');
    expect(out).not.toContain('Type "yes"');
    expect(gitHub.changes).toHaveLength(length);
  });

  describe('Changed by hand', () => {
    const changed = async () => {
      const { folder, gitHub } = await finished('pro');
      gitHub.byHand((state) => {
        Object.assign(state.repository ?? {}, { has_wiki: true, description: 'By hand' });
        state.topics = ['by-hand'];
        for (const { rules } of state.ruleSets as unknown as {
          rules: { type: string; parameters: object }[];
        }[])
          Object.assign(rules.find(({ type }) => type === 'pull_request')?.parameters ?? {}, {
            required_approving_review_count: 2,
          });
      });
      return { folder, gitHub, before: gitHub.changes.length };
    };
    const review = 'main_branch.rules.pull_request.required_approving_review_count';

    it('shows both values of each difference before it asks', async () => {
      const { folder, gitHub, before } = await changed();
      const file = settingsOf(folder);
      const { out } = await gitHub.setUp(folder, '', '', '', '');
      const list = out.slice(0, out.indexOf('Which one counts?'));
      expect(list).toContain('4 settings are different:');
      expect(list).toContain(
        `  repository.description\n    in the file: ${String(file.repository?.description)}\n    on GitHub:   By hand\n`,
      );
      expect(list).toContain(
        '  repository.has_wiki\n    in the file: false\n    on GitHub:   true\n',
      );
      expect(list).toMatch(
        / {2}topics\n {4}in the file: \["claude-code".+\]\n {4}on GitHub: {3}\["by-hand"\]\n/,
      );
      expect(list).toContain(`  ${review}\n    in the file: 0\n    on GitHub:   2\n`);
      expect(gitHub.changes).toHaveLength(before);
      expect(settingsOf(folder)).toEqual(file);
    });

    it('changes GitHub, the file, or nothing, as the owner says for each', async () => {
      const { folder, gitHub, before } = await changed();
      const file = settingsOf(folder);
      const { code, out } = await gitHub.setUp(folder, 'github', 'file', '', 'file');
      expect(code).toBe(0);
      expect(out).toContain('Changed in the file: repository.description');
      expect(out).toContain('Changed on GitHub: repository.has_wiki');
      expect(settingsOf(folder)).toEqual({
        ...file,
        repository: { ...file.repository, description: 'By hand' },
      });
      expect(gitHub.state.repository).toMatchObject({ has_wiki: false, description: 'By hand' });
      expect(gitHub.state.topics).toEqual(['by-hand']);
      expect(
        gitHub.changes.slice(before).map(({ method, body }) => [method, Object.keys(body)]),
      ).toEqual([
        ['PATCH', ['has_wiki']],
        ['PUT', ['name', 'target', 'enforcement', 'bypass_actors', 'conditions', 'rules']],
      ]);
      const again = await gitHub.setUp(folder);
      expect(again.out).toContain('One setting is different:\n  topics\n');
    });
  });

  it('makes a rule that somebody deleted again, and never takes it out of the file', async () => {
    const { folder, gitHub } = await finished('pro');
    const file = settingsOf(folder);
    gitHub.byHand((state) => {
      state.ruleSets = [];
    });
    const kept = await gitHub.setUp(folder, 'github');
    expect(kept.out).toContain(
      '  main_branch\n    in the file:\n      name: Main branch\n      enforcement: active\n',
    );
    expect(kept.out).toContain('\n    on GitHub:   nothing\n');
    expect(kept.out).toContain('The file keeps it.');
    expect(settingsOf(folder)).toEqual(file);
    await gitHub.setUp(folder, 'file');
    expect(gitHub.state.ruleSets).toHaveLength(1);
  });

  it('says what the plan does not allow, and what is weaker then', async () => {
    const { folder, gitHub } = await finished('free');
    const { code, out } = await gitHub.setUp(folder);
    expect(code).toBe(0);
    expect(out).toContain(
      'GitHub does not protect the main branch here. It says: Upgrade to GitHub Pro',
    );
    expect(out).toContain('"git push --no-verify" passes by it');
    expect(out).toContain('lets you merge a change with a failed check');
    expect(gitHub.state.ruleSets).toEqual([]);
  });

  it('does not promise that a rule in a private repository works', async () => {
    const { folder, gitHub } = await finished('pro');
    expect(gitHub.state.ruleSets).toHaveLength(1);
    const { out } = await gitHub.setUp(folder);
    expect(out).toContain('only with a paid plan');
    expect(out).toContain('"git push --no-verify" passes by it');
  });

  it('offers what is only possible after the owner made the repository public', async () => {
    const { folder, gitHub } = await finished();
    gitHub.byHand(({ repository = { private: false } }) => {
      repository.private = false;
      repository.security_and_analysis = {
        secret_scanning: { status: 'enabled' },
        secret_scanning_push_protection: { status: 'disabled' },
      };
    });
    const { out } = await gitHub.setUp(folder, 'github', 'file', 'file', 'file');
    expect(out).toContain('PUBLIC, everybody can see it');
    expect(out).toContain(
      '  repository.visibility\n    in the file: private\n    on GitHub:   public\n',
    );
    expect(out).toContain('Changed on GitHub: main_branch');
    expect(settingsOf(folder).repository?.visibility).toBe('public');
    const { state } = gitHub;
    expect(state.reports).toBe(true);
    expect(gitHub.changes.at(-1)).toMatchObject({
      method: 'POST',
      path: 'repos/octocat/openspec-autobuild/rulesets',
      body: { target: 'branch', conditions: { ref_name: { include: ['~DEFAULT_BRANCH'] } } },
    });
    expect((await gitHub.setUp(folder)).out).not.toContain('does not protect');
  });

  it('makes it private again, and then turns on nothing that is only free in public', async () => {
    const { folder, gitHub } = await finished();
    gitHub.byHand(({ repository = { private: false } }) => {
      repository.private = false;
    });
    const before = gitHub.changes.length;
    const { code, out } = await gitHub.setUp(folder, 'file', 'file', 'file', 'file', 'file');
    expect(code).toBe(0);
    expect(out).toContain('GitHub deletes its stars and watchers for good.');
    expect(out).toContain('Changed on GitHub: repository.visibility');
    expect(out).toContain('Not changed: security.');
    expect(gitHub.state.repository?.private).toBe(true);
    expect(gitHub.changes.slice(before).map(({ path }) => path)).toEqual([
      'repos/octocat/openspec-autobuild',
    ]);
  });

  it.each(['file', 'github', ''])(
    'sends and writes no empty values while GitHub Actions is off, after the answer "%s"',
    async (answer) => {
      const { folder, gitHub } = await finished();
      gitHub.byHand((state) => {
        state.actions = { enabled: false };
      });
      const [before, file] = [gitHub.changes.length, settingsOf(folder)];
      const { code, out } = await gitHub.setUp(folder, answer, answer, answer);
      expect(code).toBe(0);
      expect(out).toContain('One setting is different:\n  actions.enabled\n');
      expect(out).toContain('actions.allowed_actions, actions.sha_pinning_required');
      expect(gitHub.changes.slice(before).map(({ body }) => body)).toEqual(
        answer === 'file' ? [file.actions] : [],
      );
      expect(settingsOf(folder)).toEqual(
        answer === 'github' ? { ...file, actions: { ...file.actions, enabled: false } } : file,
      );
    },
  );

  it('keeps what somebody wrote into the file while it asked', async () => {
    const { folder, gitHub } = await finished();
    gitHub.byHand(({ repository }) => Object.assign(repository ?? {}, { description: null }));
    const path = join(folder, '.github/repository.json');
    const { out } = await gitHub.talk(folder, {
      'repository.description': () => {
        writeFileSync(
          path,
          readFileSync(path, 'utf8').replace('"homepage": ""', '"homepage": "https://example.com"'),
        );
        return 'github';
      },
    });
    expect(out).toContain('Changed in the file: repository.description');
    expect(settingsOf(folder).repository).toMatchObject({
      description: '',
      homepage: 'https://example.com',
    });
  });

  it('leaves another remote with the name origin alone', async () => {
    const folder = project();
    const elsewhere = connected(folder);
    const gitHub = new PlayedGitHub();
    const { code, err } = await gitHub.setUp(folder, 'yes', 'yes', 'yes');
    expect(code).toBe(1);
    expect(err).toContain(`"origin" of this copy is ${elsewhere}`);
    expect(branchesOf(gitHub.address)).toEqual([]);
  });
});
