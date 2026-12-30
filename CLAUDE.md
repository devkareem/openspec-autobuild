# OpenSpec Autobuild

A program that builds, tests and reviews all planned OpenSpec changes of a project while the person is away. So far it can only list the changes that are left (`src/project-scan`). The rest is planned.

- `docs/PRODUCT.md`: scope, words, decisions, build order. The source of truth.
- `docs/LESSONS.md`: what our first unattended build taught us.
- `docs/FACTS.md`: what we know about OpenSpec and the agents. Check a fact again before you build on it.
- `openspec/changes`: the planned work. `openspec/config.yaml`: constraints for every change.

`scripts/repository` is for the repository and not part of the program: the search for private things before a push (`pnpm search:private`, `pnpm hook:on`, `pnpm one-commit`), and the settings on GitHub (`pnpm github`). Only `judge.ts` decides what is private in commits. Node starts these files without a build, so their imports end in `.ts`.

`pnpm check` runs lint, types and tests. `pnpm format` formats, and `pnpm specs` validates OpenSpec. The tests compile the program and start it with real OpenSpec and Git in temporary folders.

Each capability has a folder in `src`. Others import only its `index.ts`, and lint checks that. Every text that stops the program is a `Problem`: one plain sentence, and what to do next.

This repository will become public. Never write the name of a private project, a person or a path of somebody's computer into it, and never add a picture of a private project. Do not publish or push anything unless the owner asks.
