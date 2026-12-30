// GitHub is played by testing/gh.ts. Its answers have the form of GitHub's documents and were not
// recorded from a real account.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, photograph } from '../../test/helpers.js';
import {
  branchesOf,
  emptyOnGitHub,
  emptyRemote,
  finished,
  PlayedGitHub,
  project,
  script,
  settingsOf,
} from './testing/project.js';

describe('Nothing happens on GitHub without a yes', () => {
  it('The first time', async () => {
    const folder = project();
    const gitHub = new PlayedGitHub();
    const before = photograph(folder);

    const no = await gitHub.setUp(folder, 'no');
    expect(no).toMatchObject({ code: 0, err: '' });
    expect(no.out).toContain('Signed in to GitHub as: octocat');
    expect(no.out).toContain('octocat/openspec-autobuild, which does not exist yet');
    expect(no.out).toContain('Make the private repository octocat/openspec-autobuild');
    const settings = settingsOf(folder);
    for (const part of ['repository', 'actions', 'workflows', 'security'])
      for (const key of Object.keys(settings[part] ?? {}))
        if (key !== 'visibility') expect(no.out).toContain(`  ${part}.${key}: `);
    expect(no.out).toContain('  topics: ["claude-code"');
    expect(no.out).toContain('Nothing was made, and nothing was changed.');
    expect(gitHub.changes).toEqual([]);
    expect(photograph(folder)).toEqual(before);

    const yes = await gitHub.setUp(folder, 'yes');
    expect(yes).toMatchObject({ code: 0, err: '' });
    expect(gitHub.changes[0]).toMatchObject({
      method: 'POST',
      path: 'user/repos',
      body: { name: 'openspec-autobuild', private: true },
    });
    const { state } = gitHub;
    expect(state.repository).toMatchObject({
      private: true,
      description: settings.repository?.description,
      has_wiki: false,
      allow_squash_merge: false,
      delete_branch_on_merge: true,
    });
    expect(state.topics).toEqual(settings.topics);
    expect(state.actions).toEqual(settings.actions);
    expect(state.workflows).toEqual(settings.workflows);
    // The hook and the push are steps of their own, and nobody said yes to them.
    expect(git(folder, 'remote')).toBe('');
    expect(branchesOf(gitHub.address)).toEqual([]);
    expect(photograph(folder)).toEqual(before);
  });

  it('The first time, with a file that says "public" from an earlier repository', async () => {
    const folder = project();
    const file = join(folder, '.github/repository.json');
    writeFileSync(file, readFileSync(file, 'utf8').replace('"private"', '"public"'));
    const gitHub = new PlayedGitHub();
    const { code, out, err } = await gitHub.setUp(folder, 'yes');
    expect({ code, err }).toEqual({ code: 0, err: '' });
    expect(out).toContain('The file says "public". It is made private all the same.');
    const { state } = gitHub;
    expect(state.repository?.private).toBe(true);
    expect(state.topics).toEqual(settingsOf(folder).topics);
    expect(state.actions).toEqual(settingsOf(folder).actions);
    expect(state.workflows).toEqual(settingsOf(folder).workflows);
  });

  it('Nobody is signed in', async () => {
    const gitHub = new PlayedGitHub({ signedIn: false });
    const { code, out, err } = await gitHub.setUp(project(), 'yes', 'yes');
    expect({ code, out }).toEqual({ code: 1, out: '' });
    const [message = '', next = ''] = err.split('\n');
    expect(message).toBe('Nobody is signed in to GitHub on this computer.');
    expect(next).toContain('gh auth login');
    expect(err).not.toMatch(/password|token|key/i);
    expect(gitHub.changes).toEqual([]);
  });

  it.each([[[]], [['']], [['y', 'y', 'y', 'y']], [['no', 'no', 'no', 'no']], [['yes please']]])(
    'changes nothing at all after the answers %j',
    async (answers) => {
      const folder = project();
      const fresh = new PlayedGitHub();
      const before = photograph(folder);
      expect(await fresh.setUp(folder, ...answers)).toMatchObject({ code: 0, err: '' });
      expect(fresh.changes).toEqual([]);

      const existing = new PlayedGitHub({
        repository: { name: 'openspec-autobuild', private: false, has_wiki: true },
      });
      const { code, out, err } = await existing.setUp(folder, ...answers);
      expect({ code, err }).toEqual({ code: 0, err: '' });
      expect(out).toContain('Nothing was changed.');
      expect(existing.changes).toEqual([]);
      expect(branchesOf(existing.address)).toEqual([]);
      expect(photograph(folder)).toEqual(before);
    },
  );

  it.each(['free', 'pro'] as const)(
    'asks for nothing that costs money, with the plan %s',
    async (plan) => {
      const folder = project();
      const gitHub = new PlayedGitHub({ plan });
      const { code, err } = await gitHub.setUp(folder, 'yes', 'yes', 'yes', 'yes');
      expect({ code, err }).toEqual({ code: 0, err: '' });
      for (const { path, body } of gitHub.changes) {
        expect(path).toMatch(
          /^(?:user\/repos|repos\/octocat\/openspec-autobuild(?:\/(?:topics|rulesets|actions\/permissions(?:\/workflow)?))?)$/,
        );
        // The search for secrets costs money in a private repository of an organization.
        expect(body).not.toHaveProperty('security_and_analysis');
        expect(body).not.toHaveProperty('visibility');
      }
    },
  );

  it('is never made public by the file, also not after a yes to everything', async () => {
    const { folder, gitHub } = await finished();
    const file = join(folder, '.github/repository.json');
    writeFileSync(file, readFileSync(file, 'utf8').replace('"private"', '"public"'));
    const { out } = await gitHub.setUp(folder, 'file', 'yes', 'file', 'yes');
    expect(out).toContain('This script never makes it public.');
    expect(gitHub.state.repository?.private).toBe(true);
    expect(gitHub.changes).toEqual([]);
  });

  it('works only on the repository that this copy belongs to, in every way to write its address', async () => {
    const folder = project();
    git(folder, 'config', 'url.https://github.com/.insteadOf', 'gh:');
    for (const address of [
      'gh:octocat/another-name.git',
      'https://www.github.com/octocat/another-name',
    ]) {
      git(folder, 'config', 'remote.origin.url', address);
      const gitHub = emptyOnGitHub();
      const { code, out, err } = await gitHub.setUp(folder, 'file', 'yes');
      expect(code).toBe(1);
      expect(err).toContain('This copy belongs to octocat/another-name');
      expect(out).not.toContain('different');
      expect(gitHub.changes).toEqual([]);
    }
  });

  it('says when this copy is not connected with the repository, and how to connect it', async () => {
    const { folder, gitHub } = await finished();
    git(folder, 'remote', 'remove', 'origin');
    const { code, out } = await gitHub.setUp(folder);
    expect(code).toBe(0);
    expect(out).toContain(
      `This copy is not connected with octocat/openspec-autobuild on GitHub. To connect it, run: git remote add origin ${gitHub.state.address}`,
    );
    git(folder, 'remote', 'add', 'origin', gitHub.state.address);
    expect((await gitHub.setUp(folder)).out).not.toContain('not connected');
  });

  it('asks nothing when "origin" is another place than the repository on GitHub', async () => {
    for (const gitHub of [emptyOnGitHub(), new PlayedGitHub()]) {
      const folder = project();
      const elsewhere = emptyRemote();
      git(folder, 'remote', 'add', 'origin', elsewhere);
      const { code, out, err } = await gitHub.setUp(folder, 'yes', 'yes', 'yes');
      expect(code).toBe(1);
      expect(out).not.toContain('Type ');
      expect(err).toContain(`The remote "origin" of this copy is ${elsewhere}`);
      expect(err).toContain('git remote rename origin');
      expect(gitHub.changes).toEqual([]);
    }
  });

  it('stops when GitHub makes a public repository although a private one was asked for', async () => {
    const gitHub = new PlayedGitHub({ makesPublic: true });
    const folder = project();
    const { code, err } = await gitHub.setUp(folder, 'yes', 'yes', 'yes');
    expect(code).toBe(1);
    expect(err).toContain('although this script asked for a private one');
    expect(gitHub.changes).toHaveLength(1);
    expect(branchesOf(gitHub.address)).toEqual([]);
  });

  it('stops when the account may not change the settings', async () => {
    const gitHub = emptyOnGitHub({ admin: false });
    const { code, out, err } = await gitHub.setUp(project(), 'yes', 'yes');
    expect(code).toBe(1);
    expect(err).toContain(
      'The account octocat may not change the settings of octocat/openspec-autobuild.',
    );
    expect(out).not.toContain('Type ');
    expect(gitHub.changes).toEqual([]);
  });

  it('goes on where it stopped when the connection was lost', async () => {
    const folder = project();
    const gitHub = new PlayedGitHub({ lost: 'PUT repos/octocat/openspec-autobuild/topics' });
    const { code, err } = await gitHub.setUp(folder, 'yes', 'yes');
    expect(code).toBe(1);
    expect(err).toMatch(/^GitHub could not be asked: .+\nNext: .*It compares first/);
    gitHub.byHand((state) => delete state.lost);
    const { out } = await gitHub.setUp(folder, 'file', 'file', 'file', 'file', 'file');
    expect(out).toContain('Changed on GitHub: topics');
    expect(gitHub.calls.filter(({ path }) => path === 'user/repos')).toHaveLength(1);
    expect(gitHub.state.topics).toEqual(settingsOf(folder).topics);
    expect(gitHub.state.actions).toMatchObject({ sha_pinning_required: true });
  });

  it('names the command that is missing, the wrong account, and a wrong settings file', async () => {
    const folder = project();
    const missing = await script(folder, 'set-up.ts');
    expect(missing.code).toBe(1);
    expect(missing.err).toMatch(/"gh" was not found on this computer\.\nNext: .*cli\.github\.com/);

    git(
      folder,
      'remote',
      'add',
      'origin',
      'https://github.com/somebody-else/openspec-autobuild.git',
    );
    const other = await new PlayedGitHub().setUp(folder, 'yes');
    expect(other.code).toBe(1);
    expect(other.err).toContain(
      'belongs to somebody-else/openspec-autobuild, and the account octocat',
    );

    writeFileSync(join(folder, '.github/repository.json'), '{ "name": ');
    const broken = await new PlayedGitHub().setUp(folder, 'yes');
    expect(broken.code).toBe(1);
    expect(broken.err).toMatch(/^The settings in .+ cannot be read: .+\nNext: Repair the file/);
  });
});
