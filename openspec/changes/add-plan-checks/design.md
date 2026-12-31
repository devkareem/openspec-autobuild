## Context

See proposal.md and docs/LESSONS.md, 5 and 6.

## Goals / Non-Goals

**Goals:** when a run starts, every check of the plan has worked once on this computer, or the person knows why not.

**Non-Goals:** writing tests for a project that has none.

## Decisions

- **Checks come from what is there:** scripts of the package, make targets, the files of the continuous integration, CLAUDE.md or AGENTS.md. An agent reads them and proposes, and trying them shows if they work.
- **Finding out what erases data** has two sources: a list of known commands (reset, drop, prune, down with volumes), and the answer of the session. When in doubt, ask.
- **The checks are tried in the copy of `add-project-copy`.** The time of each one is kept in the plan, because the loop runs the fast ones first.

## Risks / Trade-offs

- [An unknown command erases data, and nobody noticed] → All checks run in the copy of `add-project-copy`, never in the person's folder. Services outside of it, such as a database, are named in the question.
- [Trying all checks takes long] → Show the progress, and let the person skip one. A skipped one is marked "not tried".
