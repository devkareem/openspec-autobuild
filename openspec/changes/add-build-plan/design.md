## Context

See proposal.md. In the first build, order and checks were written by hand (docs/LESSONS.md, 5, 6, 12 and 18).

## Goals / Non-Goals

**Goals:** a plan that a person can judge in two minutes.

**Non-Goals:** the shortest total time, and building side by side.

## Decisions

- **An agent proposes, the program decides.** A read-only session reads all changes and gives a structured answer: what each change needs and why. The program adds the dependencies that follow from the specs, checks names and circles, and sorts. For equal places it keeps the order in which the changes were created.
- **One file, `openspec/autobuild.yaml`:** version, builder, order with needs and reasons, checks with command, time limit, "erases data" and what they can run side by side with, limits, protection level, and the ignored files and values that the person agreed to. Comments and order of the file stay when it is written again, so a YAML library that keeps them is needed.
- **Approval is a fingerprint** of the plan and all planned changes, kept in the folder of the run and not in the project. A person approves in the terminal or through their agent.
- **A run keeps the plan that it was started with.** A new or changed plan waits until it is approved and the change that is being built is finished. Finished changes and the running one cannot be changed any more. A new change finds its place through the same rules as all others.
- **Checks come from what is there:** scripts of the package, make targets, the files of the continuous integration, CLAUDE.md or AGENTS.md. An agent reads them and proposes, and trying them shows if they work.
- **Finding out what erases data** has two sources: a list of known commands (reset, drop, prune, down with volumes), and the answer of the session. When in doubt, ask.

## Risks / Trade-offs

- [An unknown command erases data, and nobody noticed] → All checks run in the copy of `add-safe-workspace`, never in the person's folder. Services outside of it, such as a database, are named in the question.
- [Trying all checks takes long] → Show the progress, and let the person skip one. A skipped one is marked "not tried".
