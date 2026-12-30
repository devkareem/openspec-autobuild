// Every way in which the script for GitHub gives up. GitHub is played by testing/gh.ts. The codes are those of
// GitHub's documents, and the words are made up.
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { git, newFolder } from '../../test/helpers.js';
import {
  branchesOf,
  commit,
  emptyOnGitHub,
  finished,
  PlayedGitHub,
  project,
  script,
  withSearch,
} from './testing/project.js';

const REPOSITORY = 'repos/octocat/openspec-autobuild';
const said = (message: string, ...errors: string[]) =>
  JSON.stringify({ message, errors: errors.map((one) => ({ message: one })) });

describe('an answer of GitHub that does not help', () => {
  it.each<[string, string, { status: number; text: string }, string]>([
    [
      'no usable account',
      'GET user',
      { status: 200, text: '<html>' },
      'GitHub gave an answer that this script cannot read.',
    ],
    [
      'a sign-in that is not accepted anymore',
      'GET user',
      { status: 401, text: said('Bad credentials') },
      'Nobody is signed in to GitHub on this computer.',
    ],
    [
      'a sign-in that ends in the middle',
      `GET ${REPOSITORY}`,
      { status: 401, text: said('Bad credentials') },
      'Nobody is signed in to GitHub on this computer.',
    ],
    [
      'an account that is blocked',
      'GET user',
      { status: 403, text: said('Suspended') },
      'GitHub did not show who is signed in: Suspended',
    ],
    [
      'an error for the repository',
      `GET ${REPOSITORY}`,
      { status: 500, text: '' },
      'GitHub did not show the repository octocat/openspec-autobuild: it answered with the code 500',
    ],
    [
      'something else than a repository',
      `GET ${REPOSITORY}`,
      { status: 200, text: '[]' },
      'GitHub gave an answer about octocat/openspec-autobuild that this script cannot read.',
    ],
    [
      'an error for the main branch',
      `GET ${REPOSITORY}/branches/main`,
      { status: 502, text: said('Bad gateway') },
      'GitHub did not show the main branch: Bad gateway',
    ],
    [
      'settings that it does not show',
      `GET ${REPOSITORY}/actions/permissions`,
      { status: 403, text: said('Not for you') },
      'GitHub did not show the settings for GitHub Actions: Not for you',
    ],
  ])('is said, and nothing is changed: %s', async (_, request, answer, message) => {
    const gitHub = emptyOnGitHub({ answers: { [request]: answer } });
    const { code, err } = await gitHub.setUp(project(), 'yes', 'yes');
    expect(code).toBe(1);
    expect(err.startsWith(`${message}\nNext: `), err).toBe(true);
    expect(gitHub.changes).toEqual([]);
  });

  it('stops at the setting that GitHub refuses, and goes on there with the next start', async () => {
    const folder = project();
    const gitHub = new PlayedGitHub({
      answers: {
        [`PUT ${REPOSITORY}/topics`]: {
          status: 422,
          text: said('Validation failed.', 'Too many topics.'),
        },
      },
    });
    const { code, err } = await gitHub.setUp(folder, 'yes', 'yes', 'yes');
    expect(code).toBe(1);
    expect(err).toMatch(
      /^GitHub refused to change the topics: Validation failed\. Too many topics\.\nNext: What was done before stays\./,
    );
    expect(branchesOf(gitHub.address)).toEqual([]);
    gitHub.byHand((state) => delete state.answers);
    expect((await gitHub.setUp(folder, 'file', 'file', 'file', 'file', 'file')).out).toContain(
      'Changed on GitHub: topics',
    );
  });

  it('says why there is no rule for the main branch', async () => {
    const { folder, gitHub } = await finished('pro');
    gitHub.byHand((state) => {
      state.ruleSets = [];
      state.answers = { [`GET ${REPOSITORY}/rulesets`]: { status: 500, text: '' } };
    });
    expect((await gitHub.setUp(folder)).err).toMatch(
      /^GitHub did not show the rules for branches: .+500/,
    );
    gitHub.byHand((state) => {
      state.answers = {
        [`POST ${REPOSITORY}/rulesets`]: { status: 422, text: said('Invalid rule') },
      };
    });
    expect((await gitHub.setUp(folder, 'file')).err).toMatch(
      /^GitHub refused to change the rule for the main branch: Invalid rule/,
    );
    // The plan can also be the reason only when the rule is made.
    gitHub.byHand((state) => {
      state.answers = {
        [`POST ${REPOSITORY}/rulesets`]: { status: 403, text: said('Upgrade to GitHub Pro') },
      };
    });
    const { code, out } = await gitHub.setUp(folder, 'file');
    expect(code).toBe(0);
    expect(out).toContain(
      'GitHub does not protect the main branch here. It says: Upgrade to GitHub Pro',
    );
    expect(out).toContain('"git push --no-verify" passes by it');
  });
});

describe('something that is missing here', () => {
  it.each([
    ['{ "name": "x" }', 'have no usable "repository"'],
    ['[]', 'have no usable "repository"'],
    [
      '{ "name": "a/b", "repository": {}, "actions": {}, "workflows": {}, "security": {}, "main_branch": {} }',
      'have no usable "name"',
    ],
  ])('is said for the settings file %s', async (text, message) => {
    const folder = project();
    writeFileSync(join(folder, '.github/repository.json'), text);
    const gitHub = emptyOnGitHub();
    const { code, err } = await gitHub.setUp(folder, 'yes');
    expect(code).toBe(1);
    expect(err).toContain(message);
    expect(err).toContain('Next: Repair the file');
    expect(gitHub.calls).toEqual([]);
  });

  it('is said for the main branch', async () => {
    const folder = project();
    git(folder, 'branch', '-m', 'main', 'trunk');
    const { code, out } = await emptyOnGitHub().setUp(folder, 'no', 'yes');
    expect(code).toBe(0);
    expect(out).toContain('There is no branch main here either, so nothing can be pushed.');
  });

  it('is said for Git', async () => {
    const { code, err } = await script(project(), 'search.ts', [], { path: [newFolder()] });
    expect(code).toBe(1);
    expect(err).toMatch(/^Git was not found on this computer\.\nNext: Install Git/);
  });
});

it('a long list of findings is cut, and says how much is left', async () => {
  const { folder } = await withSearch('Blue Heron\n');
  const files = Object.fromEntries(
    Array.from({ length: 45 }, (_, index) => [`f${index}.txt`, 'Blue Heron']),
  );
  commit(folder, 'x', files);
  const { err } = await script(folder, 'search.ts');
  expect(err).toContain('45 private things were found:');
  expect(err).toContain('\n  and 5 more\n');
  for (const name of Object.keys(files)) rmSync(join(folder, name));
  const many = Object.fromEntries(Object.keys(files).map((name) => [`new-${name}`, 'fine']));
  for (const [name, text] of Object.entries(many)) writeFileSync(join(folder, name), text);
  expect((await script(folder, 'one-commit.ts', ['x'])).out).toContain('with 45 files:');
});
