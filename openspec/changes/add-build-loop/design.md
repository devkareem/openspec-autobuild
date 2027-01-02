## Context

See proposal.md and docs/LESSONS.md, 6, 17, 18 and 19. The first build used a script of about 1,000 lines for one project. Its loop worked, but its checks, order and services were written for that project.

## Goals / Non-Goals

**Goals:** the loop knows nothing about a language, framework or service. All of that is in the plan.

**Non-Goals:** building several changes at once.

## Decisions

- **State is one file,** written whole to a new file and then renamed, so a crash cannot leave half of it. Each step is written down before it starts, and is safe to repeat.
- **Checks are never repaired by the program.** A repeated run only tells if a failure is chance.
- **Fast checks run first,** by the times of this run, and a failure ends the round early. Before a review and at the end, all of them run. Checks that the plan marks as independent may run side by side. No check is left out to save time.
- **Random data.** The output of a failed test stays complete, because the numbers to repeat it are in there. The prompt tells the session to repeat exactly this case before it changes something.
- **Prompts are files** with named gaps, not strings in the code, so that people can read and correct them. They say what is wanted and what is forbidden, and name the checks of the plan.
- **A run keeps the plan that it was started with.** A new or changed plan waits until it is approved and the change that is being built is finished. Finished changes and the running one cannot be changed any more. A new change finds its place through the same rules as all others.
- **The plan decides about the workspace.** Files and values that the person agreed to are read from the approved plan and given to `safe-workspace`. The protection level follows with `add-safe-workspace`.
- **No real agent without protection.** In our first build, a session took down programs of the person twice by accident. So until `add-safe-workspace` is there, `start` works with the scripted agent of the tests only. That change takes the refusal out and builds the trial project with Claude Code.
- **A secret that is known only by its name does not change the task.** Since `add-codex-sessions`, a value counts as secret when the name of its variable ends in words such as PASSWORD or KEY. With `DB_PASSWORD=postgres`, the word "postgres" would also be replaced in the task and in the answer, and a session would build something else. Such values are still replaced in logs and records, and a secret that the plan names is replaced everywhere.

## Risks / Trade-offs

- [A session skips a test, and nobody notices] → `add-build-proofs` catches that. Until then, the loop builds only the trial project.
- [The scripted agent does what we expect, and a real one does not] → `add-safe-workspace` makes up for the real runs of this change, `add-build-proofs` and `add-review-loop`, before anything is built on real projects.
