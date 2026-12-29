// GitHub is played by testing/gh.ts, and the push goes to a folder. Nothing leaves this computer.
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, put } from '../../test/helpers.js';
import { branchesOf, commit, PlayedGitHub, project } from './testing/project.js';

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
  return { folder, gitHub: new PlayedGitHub() };
}

describe('Private things are found before a push', () => {
  it('Who wrote it', async () => {
    const { folder, gitHub } = twoPeople();
    // Yes to the repository, no to the hook, no to the push.
    const { code, out, err } = await gitHub.setUp(folder, 'yes', 'no', 'no');
    expect({ code, err }).toEqual({ code: 0, err: '' });
    const question = out.indexOf('Send 4 commits of main to');
    expect(question).toBeGreaterThan(0);
    const shown = out.slice(0, question);
    expect(shown).toContain(
      '4 commits will show these names and mail addresses to everybody who can see the repository:',
    );
    expect(shown).toContain('  Test <test@example.com>, 1 of them\n');
    expect(shown).toContain('  Red Kite <583231+octocat@users.noreply.github.com>, 2 of them\n');
    expect(shown).toContain(
      '  Mo at Blue Heron <mo@office.example.com>, 1 of them. THIS IS ON YOUR LIST OF PRIVATE NAMES\n',
    );
    expect(shown).toContain('  git config user.email "583231+octocat@users.noreply.github.com"\n');
    expect(shown).toContain('Commits that exist keep their address.');
    expect(shown).toContain('set a budget of 0 dollars');
    expect(out).toContain('Nothing was pushed.');
    expect(branchesOf(gitHub.address)).toEqual([]);
    expect(git(folder, 'remote')).toBe('');
  });

  it('sends the main branch after a yes, also with the search turned on', async () => {
    const { folder, gitHub } = twoPeople();
    git(folder, 'switch', '--quiet', '-c', 'work');
    commit(folder, 'Not ready');
    const { code, out, err } = await gitHub.setUp(folder, 'yes', 'yes', 'yes');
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
    const { code, out, err } = await gitHub.setUp(folder, 'yes', 'no', 'yes', 'yes');
    expect(code).toBe(1);
    expect(out).not.toContain('Send ');
    expect(err).toContain(
      `  notes.txt, line 1: the name in line 1 of your list, since the commit ${bad.slice(0, 10)} "Add"\n`,
    );
    expect(err).toContain('\nNext: Take it out of the commits');
    expect(branchesOf(gitHub.address)).toEqual([]);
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
});
