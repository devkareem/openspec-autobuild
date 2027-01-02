/**
 * What the sessions of a change have to know and what its own documents do not say, also its reviewers.
 * Which changes are built, and in which order, is not here: "pnpm autobuild:plan" works that out.
 */
const besideAnother = `- Decided by the owner on 2027-01-01: this change is built while the other unattended build on this computer goes on, so nothing in it may disturb that one.
- The program that you build may not start a real agent, neither Claude Code nor Codex, also not for a short trial. Such a session would have none of the rules that hold for you, and one of its commands could stop programs of others. Use the scripted agent. The real runs are made up for in "add-safe-workspace".
- No test starts, stops, pauses or changes a container or Docker itself. Where the program looks at containers, use the stand-in for the answers of Docker.
- A server in a test takes a free port that the system gives it. A test stops only what it started itself, by its process id and its start time.
- Change no settings of the computer, and never let it sleep to try something.`;

export const notes = {
  'add-build-loop': besideAnother,
  'add-build-proofs': besideAnother,
  'add-review-loop': besideAnother,
  'add-stuck-changes': besideAnother,
  'add-project-copy': `- The owner allowed this change next to another unattended build that is running on this computer. More than thirty containers of other projects run here too, and that build uses some of them. For all of them, only look: "docker ps" and "docker inspect".
- A test may start containers of its own, from a small image that is already here, such as redis:7-alpine or node:22-bookworm. It stops and removes them only by the full id that "docker run" gave back to it. Never use a name, a filter, a label, a list or "prune" for that, and never stop, pause or restart Docker itself. A container that restarts all the time needs a limit for its memory and processor, a small number of restarts, and has to be gone after the test, also after a failed one.
- When Docker is not there, as in the Linux container of these checks and on the macOS computers of GitHub, such a test says so and is left out. So test the same with a stand-in for the answers of Docker, which runs everywhere.
- The program and its tests see the containers and programs of this computer. Never write a name, a port or a path of them into the repository, also not into a recorded answer, a test or evidence.md. Make up every one of them.
- The tests watch for changes of containers, and the other build starts and stops its own ones at any time. So a test may only judge what it started itself.
- Decided after the fourth review: "clean" no longer finds out for every kind of repository if its work is elsewhere. Four reviews showed that this has no end. It only removes a plain copy, and the requirement "The copy can be removed" says so now, with a scenario of its own. Plain means all of this, and whatever is not on this list keeps the copy:
  1. The only repository on the disk in the copy is its own, also in folders that Git ignores. Another one, a worktree, a bare one or a fetched submodule is named, and nobody looks into it.
  2. In its .git folder are only names from a short list of what an ordinary, finished state has. Find that list by trying: commit, amend, merge, a finished rebase, a stash that was taken back, and the tidying up of Git. An unknown name, such as that of a stopped rebase or a list of worktrees, keeps the copy.
  3. Each file is unchanged or ignored, as now. There is no stash.
  4. The person's repository is there and has the commit that the run began with, and a branch of it has every commit that a name in the copy leads to.
  This answers P55 to P59. Take out the code that is no longer needed for it: the search for ids in the files of Git, what is known about shallow clones, and what counts as being elsewhere. The command that gets missing commits stays for the one repository. Keep the check simple enough to read in one go, also when it then refuses more often than it has to. A person can always delete the folder by hand, and the message says which one, also when the project is gone.
  Bring design.md, the texts, the tests and the random lives in line with this. A life that ends with more than a plain copy now expects that the copy stays. Leave the copy itself and the watch as they are, because the last review found nothing open there.`,
  'add-plan-checks': `- Decided after the fourth review: the program no longer finds out what looks like a password or where one stands. In each of the four reviews that guess had gaps, and the last one found four more (P48 to P51). Now there is one rule, and the new requirement "What the person passes on stays hidden" says it: whatever the files and variables of the plan have is hidden, unless the last commit has it too. What is in the commit can be read by everybody who has the code, also by every session, so it is no secret there. This answers P48 to P54. The rule was tried in a small trial of less than 100 lines with all cases of the reviews, and nothing was shown:
  1. Take each line of a file or variable as it is written, and as JSON means it. In it, take every row of up to 12 words that stand next to each other, with the signs between them, and also with the signs right before or behind it. A word is letters and numbers only. Leave out rows with fewer than 4 signs. Names, quotes, comments and the kind of file do not matter.
  2. Take away every row that stands in a file of the last commit as whole words, or in the name of one. Files that are binary or larger than 1 MB can be left out there, because then only more is hidden. Use the files of the fresh copy before the first check changes them, and not those that the plan passes on.
  3. Hide what is left wherever it stands in a line, also as JSON and an address write it. Where several overlap, hide all of it as one piece. Only one exception: a match inside of a longer word that the commit has, such as "pass" in "password", stays.
  4. In its place stands the file and the line, as now, or the name of the variable.
  5. The value of a variable under "secrets" is hidden in any case, as a whole and line by line, also when it is short or the commit has it. The question about erasing data goes through this too (P50). Apart from that, the question shows the server and the name of the database, because nobody can decide without them.
  Take out what guesses: isKey, isOrdinary, NAMED, USER, the ends of values, the places of a password and everything else in src/build-plan/passwords.ts that is no longer needed. The code of "Basic" in a header stays. terminal.ts of src/agent-sessions stays as it is, and is no longer used for this. Do not add a second rule for a special case. When something is shown that should not be, it is either in the commit, or the one rule is built wrong.
  Look at each place of the commit and of a line once, however many rows there are. The trial learned a file of 200 KB in 4 seconds and cleaned 20,000 lines in less than half a second on a busy computer. A file of the plan that is larger than 256 KB or binary is not looked at, and the person is told that by name before the checks are tried.
  docs/plan-file.md says the rule in a few sentences, with its limits: fewer than 4 signs, a word that the code has too, and a file that is too large. It names "secrets" as the way out for the first two. Bring design.md, the texts and the tests in line with it. The random test makes up files of any kind with secrets at any place, and a commit with some of the same words. It checks that nothing with 4 signs or more that is not in the commit is shown, and that a line with only words of the commit stays as it is.
- Leave everything else of this change as it is: the last review found nothing open there, apart from the smaller P12, P13 and P22. Repair these three too if that is small.
- Docker and the containers of this computer are not needed for this.`,
};

/**
 * Scenarios that cannot have a test here. This list is fixed before the start, so a session cannot
 * excuse itself from a test. Written as "requirement > scenario". So far, none.
 */
export const cannotTestHere = {};

export const limits = {
  /** Changes that are built at the same time, when the plan allows it. */
  atOnce: 3,
  /** Rounds of fixing after failed checks before a change counts as stuck. */
  fixRounds: 5,
  /** Reviews that found serious problems. After the last one, the owner decides how it goes on. */
  reviews: 4,
  /** Hours of work on one change, without waiting for the usage limit. No repair starts after them. */
  hours: 8,
  /** From this review with serious problems on, a session looks for the shared cause first. */
  stepBackFrom: 2,
  /** After this many reviews with serious problems, a new session takes over the fixing. */
  newSessionAfter: 3,
  /** Tries of a change whose sessions broke, each by a new one that goes on with the saved work. */
  tries: 2,
  /** A session that shows no sign of life for this long is stopped and continued. */
  silentMinutes: 50,
  /** A session that waits for the service by itself may be silent for longer. */
  waitingHours: 6,
};

export const model = { name: 'claude-opus-5-6', effort: 'xhigh' };
/** Finished changes come together here. Each change has a branch of its own until then. */
export const branch = 'build/pending';
export const branchOf = (change) => `build/${change}`;
export const HOME = '.autobuild';
