# OpenSpec Autobuild

A program that builds, tests and reviews all planned OpenSpec changes of a project while the person is away. So far it can list the changes that are left (`src/project-scan`), keep sessions of a coding agent alive through limits and crashes (`src/agent-sessions`), plan their order, find and try the checks of the project, and take the approval of the person (`src/build-plan`), and give a run a copy of the project and a watch over the programs of others (`src/safe-workspace`). The command `builder` tries each agent, `plan` lets one read all changes, and `copy` and `clean` make and remove the copy. The rest is planned.

- `docs/PRODUCT.md`: scope, words, decisions, build order. The source of truth.
- `docs/LESSONS.md`: what our first unattended build taught us.
- `docs/FACTS.md`: what we know about OpenSpec and the agents. Check a fact again before you build on it.
- `docs/add-a-builder.md`: how to add another agent, and what each part of an adapter does.
- `docs/plan-file.md`: every field of `openspec/autobuild.yaml`. A test compares the page with the program.
- `openspec/changes`: the planned work. `openspec/config.yaml`: constraints for every change.

`site/` is the website, with its own list of packages, and not part of the program. `pnpm site:build` builds it and follows every link, `pnpm site:dev` shows it while you work. Words and numbers of the scenes are in `site/src/scenes/words.ts`, all colors in `site/src/look.ts`, and the origin of each drawing in `site/ORIGINS.md`. Every step is drawn as a still picture when the site is built. `site/src/scenes/play.ts` runs in the browser and only moves things into it, so a movement that is stopped leaves the still picture. Its tests are in `test/site`.

`scripts/repository` is for the repository and not part of the program: the search for private things before a push (`pnpm search:private`, `pnpm hook:on`, `pnpm one-commit`), and the settings on GitHub (`pnpm github`). Only `judge.ts` decides what is private in commits. Node starts these files without a build, so their imports end in `.ts`.

`pnpm check` runs lint, types and tests. `pnpm format` formats, and `pnpm specs` validates OpenSpec. The tests compile the program and start it with real OpenSpec and Git in temporary folders.

The tests never start a real coding agent. They use the scripted agent in `test/scripted-agent`, or a stand-in that plays the recordings of Claude Code or Codex in `test/recordings`. Every adapter has to pass `test/agent-contract.ts`. The stand-in for Docker and the real containers of a test are both in `test/docker.ts`. Without Docker, only the stand-in is tested. A stand-in answers the question for the checks of a project from a list of its own, and finds none unless a test says so (`test/planned.ts`, `test/checked.ts`). Everything special about an agent is in its own files, `claude-*` and `codex*`, and the list of all agents is in `builders.ts`. What the variables of the terminal mean is the same for all, and only in `terminal.ts`: which are secret, and which belong to an outer session.

`trial/` is a project of its own, on which whole builds are tried, and is no part of the program. Never build in it. `node scripts/trial-copy.ts` makes a copy for one try. docs/trial-project.md explains it and its trap. Nothing in `trial/` may speak of that trap, and a session that builds the project must not read that page or docs/conflux-trial.md.

The tests called `*.random.test.ts` play random lives, and print the seed of a failure. `SEED` repeats one, and `LIVES` plays more of them.

Each capability has a folder in `src`. Others import only its `index.ts`, and lint checks that. What a run keeps outside of the project is in the folder that `src/run-folder` names. A test that comes near it needs the home folder of `test/planned.ts`, so that nothing is written into the real one. The plan file belongs to the person: only `src/build-plan/edit.ts` changes it, line by line, and never with a library that writes it anew. Every text that stops the program is a `Problem`: one plain sentence, and what to do next. A command of the project, such as a check, is only ever started by `runCommand` of `src/agent-sessions`, because that ends everything that it started. What a check prints is cleaned by one rule, in `src/build-plan/hide.ts`: whatever the person passes on is hidden, unless the last commit has it. Never add a guess there about what a secret looks like.

This repository will become public. Never write the name of a private project, a person or a path of somebody's computer into it, and never add a picture of a private project. Do not publish or push anything unless the owner asks.
