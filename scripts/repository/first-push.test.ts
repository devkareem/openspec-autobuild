// GitHub is played by testing/gh.ts, and the push goes to a folder. Nothing leaves this computer.
import { chmodSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, put } from '../../test/helpers.js';
import {
  branchesOf,
  commit,
  emptyOnGitHub,
  emptyRemote,
  PlayedGitHub,
  project,
  script,
} from './testing/project.js';

/** A project with commits of two people, and a repository on GitHub that is still empty. */
function twoPeople() {
  const folder = project({ names: 'Blue Heron\n' });
  const as = (name: string, mail: string, message: string) =>
    git(
      folder,
      '-c',
      `user.name=${name}`,
      '-c',
      `user.email=${mail}`,
      'commit',
      '--quiet',
      '--allow-empty',
      '-m',
      message,
    );
  as('Red Kite', '583231+octocat@users.noreply.github.com', 'One');
  as('Red Kite', '583231+octocat@users.noreply.github.com', 'Two');
  as('Mo at Blue Heron', 'mo@office.example.com', 'Three');
  // Written by one and committed by another, as after a rebase or a patch.
  git(
    folder,
    ...['-c', 'committer.name=Li at Blue Heron', '-c', 'committer.email=li@office.example.com'],
    ...['commit', '--quiet', '--allow-empty', '-m', 'Four'],
  );
  return { folder, gitHub: emptyOnGitHub() };
}

describe('Private things are found before a push', () => {
  it('Who wrote it', async () => {
    const { folder, gitHub } = twoPeople();
    // No to the hook, and no to the push.
    const { code, out, err } = await gitHub.setUp(folder, 'no', 'no');
    expect({ code, err }).toEqual({ code: 0, err: '' });
    const question = out.indexOf('Send 5 commits of main to');
    expect(question).toBeGreaterThan(0);
    const shown = out.slice(0, question);
    expect(shown).toContain(
      '5 commits will show these names and mail addresses to everybody who can see the repository:',
    );
    expect(shown).toContain('  Test <test@example.com>, 2 of them\n');
    expect(shown).toContain('  Red Kite <583231+octocat@users.noreply.github.com>, 2 of them\n');
    expect(shown).toContain(
      '  Mo at Blue Heron <mo@office.example.com>, 1 of them. THIS IS ON YOUR LIST OF PRIVATE NAMES\n',
    );
    expect(shown).toContain(
      '  Li at Blue Heron <li@office.example.com>, 1 of them. THIS IS ON YOUR LIST OF PRIVATE NAMES\n',
    );
    expect(shown).toContain('  git config user.email "583231+octocat@users.noreply.github.com"\n');
    expect(shown).toContain('Commits that exist keep their address.');
    expect(shown).toContain('set a budget of 0 dollars');
    expect(out).toContain('Nothing was pushed.');
    // The first push connects it, so nobody has to do that by hand.
    expect(out).not.toContain('not connected');
    expect(branchesOf(gitHub.address)).toEqual([]);
    expect(git(folder, 'remote')).toBe('');
  });

  it('sends the main branch after a yes, also with the search turned on', async () => {
    const { folder, gitHub } = twoPeople();
    git(folder, 'switch', '--quiet', '-c', 'work');
    commit(folder, 'Not ready');
    const { code, out, err } = await gitHub.setUp(folder, 'yes', 'yes');
    expect({ code, err }).toEqual({ code: 0, err: '' });
    expect(out).toContain('Turned on.');
    expect(out).toContain(`Pushed: main is at ${gitHub.address} now.`);
    expect(branchesOf(gitHub.address)).toEqual(['refs/heads/main']);
    expect(git(gitHub.address, 'rev-parse', 'main')).toBe(git(folder, 'rev-parse', 'main'));
    expect(git(folder, 'config', 'remote.origin.url').trim()).toBe(gitHub.address);
    // No sign-in and no setting of Git stays behind.
    expect(git(folder, 'config', '--local', '--list')).not.toContain('credential');
  });

  it('does not ask for the push when something private is in the history', async () => {
    const { folder, gitHub } = twoPeople();
    const bad = commit(folder, 'Add', { 'notes.txt': 'for Blue Heron' });
    commit(folder, 'Remove', { 'notes.txt': 'for nobody' });
    const { code, out, err } = await gitHub.setUp(folder, 'no', 'yes', 'yes');
    expect(code).toBe(1);
    expect(out).not.toContain('Send ');
    expect(err).toContain(
      `  notes.txt, line 1: the name in line 1 of your list, since the commit ${bad.slice(0, 10)}\n`,
    );
    expect(err).toMatch(
      /\nNext: Go to the branch main\. Remove it from your files, .+pnpm one-commit/,
    );
    expect(branchesOf(gitHub.address)).toEqual([]);

    // That leads out of it, as often as it is needed.
    git(folder, 'config', 'user.name', 'Red Kite');
    await script(folder, 'one-commit.ts', ['Start']);
    commit(folder, 'x', { 'notes.txt': 'again Blue Heron' });
    expect((await gitHub.setUp(folder, 'no', 'yes')).code).toBe(1);
    put(join(folder, 'notes.txt'), 'for nobody');
    expect((await script(folder, 'one-commit.ts', ['Start'])).code).toBe(0);
    const again = await gitHub.setUp(folder, 'yes', 'yes');
    expect(again).toMatchObject({ code: 0, err: '' });
    expect(again.out).toContain('  Red Kite <test@example.com>, 1 of them\n');
    expect(again.out).not.toContain('Heron');
    expect(git(gitHub.address, 'log', '--format=%s', 'main')).toBe('Start\n');
  });

  it('needs the list of private names, also when it is empty', async () => {
    const folder = project({ names: null });
    const gitHub = new PlayedGitHub();
    const { code, err } = await gitHub.setUp(folder, 'yes', 'no', 'yes');
    expect(code).toBe(1);
    expect(err).toContain('The list of private names is missing');
    expect(branchesOf(gitHub.address)).toEqual([]);
    // It goes on with the push once the list is there, and does not make the repository again.
    put(join(folder, '.autobuild/private-names.txt'), '');
    const { out } = await gitHub.setUp(folder, 'no', 'yes');
    expect(out).toContain('Pushed: main');
    expect(gitHub.calls.filter(({ path }) => path === 'user/repos')).toHaveLength(1);
  });

  it.each([
    ['off', 'no'],
    ['on', 'yes'],
  ])(
    'sends only the commit that was shown, also when main goes on, with the search %s',
    async (_, hook) => {
      const { folder, gitHub } = twoPeople();
      const shown = git(folder, 'rev-parse', 'main').trim();
      const { code, out } = await gitHub.talk(folder, hook, () => {
        commit(folder, 'Too late', { 'late.txt': 'Blue Heron' });
        return 'yes';
      });
      expect(code).toBe(0);
      expect(out).toContain('Send 5 commits of main to');
      expect(out).toContain('The later commits were not searched, and were not sent.');
      expect(git(gitHub.address, 'rev-parse', 'main').trim()).toBe(shown);
      // The later commit is a direct push to main now.
      expect(git(folder, 'rev-parse', '--abbrev-ref', 'main@{upstream}').trim()).toBe(
        'origin/main',
      );
      expect(git(folder, 'log', '--format=%s', 'origin/main..main')).toBe('Too late\n');
    },
  );

  it('says in the question that only invited people see it', async () => {
    const gitHub = emptyOnGitHub();
    expect((await gitHub.setUp(project(), 'no', 'no')).out).toContain(
      `Send 1 commit of main to ${gitHub.address}, and add it as the remote "origin"? It is a private repository.`,
    );
  });

  it('says in the question that everybody will see it', async () => {
    const gitHub = new PlayedGitHub({ repository: { name: 'openspec-autobuild', private: false } });
    const { out } = await gitHub.talk(project(), 'no', 'no');
    const [, question = ''] = /\n(Send .+)$/m.exec(out) ?? [];
    expect(question).toContain(
      '? It is a PUBLIC repository. Everybody can see it, and this cannot be undone. Type "yes"',
    );
    expect(out).not.toContain('In a private repository they use');
  });

  it('does not push when somebody makes it public while it asks about a private one', async () => {
    const gitHub = emptyOnGitHub();
    const { code, err } = await gitHub.talk(project(), 'no', () => {
      gitHub.byHand((state) => Object.assign(state.repository ?? {}, { private: false }));
      return 'yes';
    });
    expect(code).toBe(1);
    expect(err).toContain('was made public in the meantime');
    expect(branchesOf(gitHub.address)).toEqual([]);
  });

  it.each(['a push address of its own', 'a setting for every address'])(
    'does not push to another address because of %s',
    async (reason) => {
      const { folder, gitHub } = twoPeople();
      const elsewhere = emptyRemote();
      if (reason.startsWith('a push')) {
        git(folder, 'remote', 'add', 'origin', gitHub.address);
        git(folder, 'config', 'remote.origin.pushurl', elsewhere);
      } else git(folder, 'config', `url.${elsewhere}.pushInsteadOf`, gitHub.address);
      const { code, err } = await gitHub.setUp(folder, 'no', 'yes');
      expect(code).toBe(1);
      expect(err).toContain(
        `because Git would send it to ${elsewhere}, and not to ${gitHub.address}.`,
      );
      // A remote that it made stays, so the next start says the same before it asks.
      expect(git(folder, 'remote')).toBe('origin\n');
      expect([...branchesOf(elsewhere), ...branchesOf(gitHub.address)]).toEqual([]);
    },
  );

  it('never touches a remote that somebody made while it asked', async () => {
    const { folder, gitHub } = twoPeople();
    const mine = emptyRemote();
    const { code, err } = await gitHub.talk(folder, 'no', () => {
      git(folder, 'remote', 'add', 'origin', mine);
      git(folder, 'config', 'remote.origin.note', 'my own setting');
      return 'yes';
    });
    expect(code).toBe(1);
    expect(err).toMatch(
      /^Nothing was pushed, because a remote "origin" was made here in the meantime\.\nNext: .+git remote -v/,
    );
    expect(git(folder, 'config', 'remote.origin.url').trim()).toBe(mine);
    expect(git(folder, 'config', 'remote.origin.note').trim()).toBe('my own setting');
    expect([...branchesOf(mine), ...branchesOf(gitHub.address)]).toEqual([]);
  });

  it('can run twice at the same time without harm', async () => {
    const { folder, gitHub } = twoPeople();
    const first = await gitHub.talk(folder, 'no', async () => {
      expect((await gitHub.setUp(folder, 'no', 'yes')).out).toContain('Pushed: main');
      return 'yes';
    });
    expect(first.code).toBe(1);
    expect(first.err).toContain('was made here in the meantime');
    expect(git(folder, 'config', 'remote.origin.url').trim()).toBe(gitHub.address);
    expect(branchesOf(gitHub.address)).toEqual(['refs/heads/main']);
    expect((await gitHub.setUp(folder, 'no')).code).toBe(0);
  });

  it('shows the words of whoever refused the push', async () => {
    const { folder, gitHub } = twoPeople();
    const hook = join(gitHub.address, 'hooks/pre-receive');
    put(
      hook,
      '#!/bin/sh\necho "error: GH007: Your push would publish a private email address." >&2\nexit 1\n',
    );
    chmodSync(hook, 0o755);
    const { code, err } = await gitHub.setUp(folder, 'no', 'yes');
    expect(code).toBe(1);
    expect(err).toMatch(/^Git could not do "git push" in .+ It says:\n/);
    expect(err).toContain('GH007: Your push would publish a private email address.');
    expect(err).toMatch(/\nNext: What was made before stays\. .+goes on with the first push\.\n$/);
    // It does go on.
    rmSync(hook);
    expect((await gitHub.setUp(folder, 'no', 'yes')).out).toContain('Pushed: main');
  });
});
