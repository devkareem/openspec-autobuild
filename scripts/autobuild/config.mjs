/**
 * What the sessions of a change have to know and what its own documents do not say, also its reviewers.
 * Which changes are built, and in which order, is not here: "pnpm autobuild:plan" works that out.
 */
export const notes = {
  'add-agent-sessions': `- The owner allows a few small real sessions of Claude Code with their own sign-in, for tasks 2.1 and 5.1 and for nothing else: always with "--model haiku --max-budget-usd 1 --strict-mcp-config", in a new folder in the system's temporary folder, and with a tiny task. "pnpm check" never starts a real one.
- A recording becomes a public file. Before you save it in the repository, replace every path, session id, account detail, and the names of servers, plugins, skills, agents and commands from this computer with made-up ones. Read the cleaned file from start to end yourself.
- Never sign in or out, and never open, copy or print a sign-in file such as .credentials.json. For the answer "not signed in", start Claude Code with CLAUDE_CONFIG_DIR set to an empty temporary folder.
- Stopping a session with all its children is the dangerous part of this change. Another build and other Claude Code sessions are running on this computer. Windows gives process numbers out again, so a stranger can look like a child. The code must only stop a child that started after its parent, by its own number, and never use "taskkill /T", a name or a port. scripts/autobuild/processes.mjs shows one way. Tests may only stop programs that the same test started.`,
  'add-codex-sessions': `- Auto mode refused three times that a session of this build starts a whole run with both real agents, as task 4.1 asks. The owner decides about that. Do not try it, also not in another way, in smaller steps or as part of a review. Judge the rest of the task with the recorded output and the stand-ins.`,
  'add-trial-project': `- Conflux starts a real agent with the plan of the owner, and nobody has allowed that yet. Do not start it, also not in another way, in smaller steps or as part of a review. Do everything else, and read its documents and its code. Leave task 2.1 open under "Needs the owner" with the exact steps for the try: how it gets into a temporary folder without installing it for the whole computer, its settings, the highest cost, what it may touch, and how everything is removed again.`,
  'add-build-plan': `- Task 4.1 needs a real session of Claude Code that reads this repository, and nobody has allowed that yet. Do not start it, also not in another way. Do everything else of the task with the scripted agent, and leave it open under "Needs the owner" with the exact command and its highest cost.`,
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
