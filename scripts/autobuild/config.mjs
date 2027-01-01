/**
 * What the sessions of a change have to know and what its own documents do not say, also its reviewers.
 * Which changes are built, and in which order, is not here: "pnpm autobuild:plan" works that out.
 */
export const notes = {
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
