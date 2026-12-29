/**
 * The changes in build order. `needs` are the changes that must be finished first.
 * When one gets stuck, everything that does not need it still goes on.
 * `notes` are told to every session of this change, also to its reviewers.
 */
export const changes = [
  {
    name: 'add-project-scan',
    needs: [],
    notes: `- This change creates the program. From here on, the script runs these commands after every session: "pnpm install --frozen-lockfile", "pnpm format:check", "pnpm check" (lint, types and tests) and "pnpm specs". So "pnpm format:check" has to exist too.
- Leave scripts/autobuild, .agents, .claude, openspec and the documents that you may not change out of formatting, lint and Vitest. You could not repair them.
- Sample projects need their own Git repository. Create it in the system's temporary folder while the test runs, and give it a name and mail address of its own, such as test@example.com. Never run a Git command that changes something in this repository.
- Test "missing" and "too old" OpenSpec with a changed PATH or a stand-in inside the test. Do not install or remove anything on the computer.`,
  },
  {
    name: 'set-up-github',
    needs: ['add-project-scan'],
    notes: `- Prepare and test everything, but create nothing on GitHub: no repository, no setting, no push. Reading public pages and "git ls-remote" of public repositories is fine.
- GitHub's command "gh" is not installed here and stays that way. Test with a stand-in program that plays answers. Take their form from GitHub's documents, and say in the test files that they come from there and were not recorded from a real account. That this was never tried against the real GitHub belongs under "Needs the owner".
- The owner has not named an account. Write none into the repository. The script takes the account that is signed in, and shows it before it asks.
- For security problems, use GitHub's own private report. Do not write a mail address into the repository.
- Do not turn the hook on in this repository, also not through "pnpm install": its Git settings are shared with the owner's own folder. The script for the settings can turn it on as one of its steps after a yes. Test the hook in temporary repositories that push to a local folder, from a test file. "git push" typed into a shell is blocked for you.
- .autobuild/private-names.txt is the owner's real list for this build. Never copy a name from it into a file, a test or a message. Tests use made-up names, and put made-up keys together from pieces, so that no file looks as if it holds a real key.
- What only the real GitHub can show, such as a red mark on macOS, gets a test of the workflow file instead: that it runs on all three systems, that a failure is not ignored, and that a system that did not run is not shown as passed.`,
  },
  {
    name: 'add-agent-sessions',
    needs: ['add-project-scan'],
    notes: `- The owner allows a few small real sessions of Claude Code with their own sign-in, for tasks 2.1 and 5.1 and for nothing else: always with "--model haiku --max-budget-usd 1 --strict-mcp-config", in a new folder in the system's temporary folder, and with a tiny task. "pnpm check" never starts a real one.
- A recording becomes a public file. Before you save it in the repository, replace every path, session id, account detail, and the names of servers, plugins, skills, agents and commands from this computer with made-up ones. Read the cleaned file from start to end yourself.
- Never sign in or out, and never open, copy or print a sign-in file such as .credentials.json. For the answer "not signed in", start Claude Code with CLAUDE_CONFIG_DIR set to an empty temporary folder.
- Stopping a session with all its children is the dangerous part of this change. Another build and other Claude Code sessions are running on this computer. Windows gives process numbers out again, so a stranger can look like a child. The code must only stop a child that started after its parent, by its own number, and never use "taskkill /T", a name or a port. scripts/autobuild/processes.mjs shows one way. Tests may only stop programs that the same test started.`,
  },
];

/**
 * Scenarios that cannot have a test here. This list is fixed before the start, so a session cannot
 * excuse itself from a test. Written as "requirement > scenario". So far, none.
 */
export const cannotTestHere = {};

export const limits = {
  /** Rounds of fixing after failed checks, and independent reviews, before a change counts as stuck. */
  fixRounds: 5,
  reviews: 8,
  /** From this review with serious problems on, a session looks for the shared cause first. */
  stepBackFrom: 3,
  /** After this many reviews with serious problems, a new session takes over the fixing. */
  newSessionAfter: 5,
  /** Tries of one change, each by a new session that goes on with the saved work. */
  tries: 2,
  /** A session that shows no sign of life for this long is stopped and continued. */
  silentMinutes: 50,
  /** A session that waits for the service by itself may be silent for longer. */
  waitingHours: 6,
};

export const model = { name: 'claude-opus-5-6', effort: 'xhigh' };
export const branch = 'build/first-three';
export const HOME = '.autobuild';
