## Context

See proposal.md and docs/LESSONS.md, 5, 22 and 23. What `git clone` shares with its source is in docs/FACTS.md.

## Goals / Non-Goals

**Goals:** a run cannot change the person's files and branches by working. Damage to other programs is noticed and said.

**Non-Goals:** preventing damage. A session can still leave the copy and stop other programs until `add-safe-workspace` is there.

## Decisions

- **A local clone, not a worktree.** A worktree shares branches, stashes and hooks with the person's repository, so a session could damage them. A clone shares nothing. Its `origin` is removed.
- **Outside of the project folder,** in `~/.openspec-autobuild/<short id>/work`. Inside of it, tools would find the settings and packages of the outer project, and mistakes would stay hidden. The names are short because of path limits on Windows. The place can be changed, for example to another drive.
- **The program fetches from the copy** and moves the branch of the run in the person's repository. Sessions do not know that repository.
- **What the person agreed to is kept with the run.** `add-build-loop` takes the list of files and values from the plan.
- **Watching during a session.** Every 30 seconds the program looks at the start time of containers and listening programs that do not belong to the run. In our second accident, everything was back after one minute, so a look before and after would have shown nothing. What stopped or started again by itself before the run is remembered as unstable, and raises no alarm.
- **Services with a fixed name,** such as a local database in Docker, are the same for the copy and for the person's project. `add-plan-checks` finds and names them, because a reset would erase the person's data too. Until then, nothing of the project is run in the copy. Where the tool can use another name and port, the copy does.

## Risks / Trade-offs

- [A second install takes disk space and time] → Check the free space before the start, and use the package manager's cache.
- [A project needs files outside of its repository] → The check before the start fails early, and the plan names them.
- [Another program stops for its own reasons] → The run only pauses and names it with both times. One command goes on.
