## Context

See proposal.md and docs/LESSONS.md, 4, 5, 22 and 23. What the sandboxes of the agents can do is in docs/FACTS.md. Claude Code has none on Windows itself.

## Goals / Non-Goals

**Goals:** an accident of a session cannot reach the person's work. What cannot be prevented is noticed and said.

**Non-Goals:** protection from a hostile project. A project that wants to do harm can do it on any level except a separate computer. The documents say so.

## Decisions

- **A local clone, not a worktree.** A worktree shares branches, stashes and hooks with the person's repository, so a session could damage them. A clone shares nothing. Its `origin` is removed.
- **Outside of the project folder,** in `~/.openspec-autobuild/<short id>/work`. Inside of it, tools would find the settings and packages of the outer project, and mistakes would stay hidden. The names are short because of path limits on Windows. The place can be changed, for example to another drive.
- **The program fetches from the copy** and moves the branch of the run in the person's repository. Sessions do not know that repository.
- **Two levels.** *Sandbox*: the builder's own sandbox, or a container when the person set one up. *Rules*: blocked commands, the agent's own safety checks, and instructions. What the person chose is kept with the run, and `add-build-plan` later moves it into the plan.
- **Ownership of processes.** On macOS and Linux, a session gets its own process group. On Windows it runs in a job object that ends everything in it. Node cannot create one by itself, so task 1.1 tries a small helper with PowerShell first. If that is not reliable, the design has to change before anything is built on it.
- **Blocked in sessions:** `kill`, `pkill`, `killall`, stopping by name, all Docker commands that touch containers of others, push, publish, and logins. In Git Bash on Windows also `timeout`, which ends programs in the same way as `kill`. What we know about it is in docs/FACTS.md. Each refusal names another way, such as the time limit of the tool itself, because sessions used `timeout` about 150 times for good reasons.
- **A list of words is the second line and not the first.** It is checked by a hook that reads each command before it runs. But scripts and test tools can end programs too, and the next command like `timeout` is not on the list yet. The first line is the closed group of processes from task 1.1. If that also stops Git Bash from reaching strangers has to be tried, because it asks Windows for all programs of the computer.
- **Watching during a session.** Every 30 seconds the program looks at the start time of containers and listening programs that do not belong to the run. In our second accident, everything was back after one minute, so a look before and after would have shown nothing. What stopped or started again by itself before the run is remembered as unstable, and raises no alarm.
- **Services with a fixed name,** such as a local database in Docker, are the same for the copy and for the person's project. `add-build-plan` finds and names them, because a reset would erase the person's data too. Until then, nothing of the project is run in the copy. Where the tool can use another name and port, the copy does.

## Risks / Trade-offs

- [Rules can be got around] → Say so before the start, notice damage after each session, and recommend a sandbox.
- [A second install takes disk space and time] → Check the free space before the start, and use the package manager's cache.
- [A project needs files outside of its repository] → The check before the start fails early, and the plan names them.
