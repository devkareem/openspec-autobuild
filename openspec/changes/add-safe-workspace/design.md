## Context

See proposal.md and docs/LESSONS.md, 4. What the sandboxes of the agents can do is in docs/FACTS.md. Claude Code has none on Windows itself.

## Goals / Non-Goals

**Goals:** an accident of a session cannot reach the person's work. What cannot be prevented is noticed and said.

**Non-Goals:** protection from a hostile project. A project that wants to do harm can do it on any level except a separate computer. The documents say so.

## Decisions

- **Two levels.** *Sandbox*: the builder's own sandbox, or a container when the person set one up. *Rules*: blocked commands, the agent's own safety checks, and instructions. What the person chose is kept with the run, and `add-build-loop` later takes it from the plan.
- **Ownership of processes.** On macOS and Linux, a session gets its own process group. On Windows it runs in a job object that ends everything in it. Node cannot create one by itself, so task 1.1 tries a small helper with PowerShell first. If that is not reliable, the design has to change before anything is built on it.
- **Blocked in sessions:** `kill`, `pkill`, `killall`, stopping by name, all Docker commands that touch containers of others, push, publish, and logins. In Git Bash on Windows also `timeout`, which ends programs in the same way as `kill`. What we know about it is in docs/FACTS.md. Each refusal names another way, such as the time limit of the tool itself, because sessions used `timeout` about 150 times for good reasons.
- **A list of words is the second line and not the first.** It is checked by a hook that reads each command before it runs. But scripts and test tools can end programs too, and the next command like `timeout` is not on the list yet. The first line is the closed group of processes from task 1.1. If that also stops Git Bash from reaching strangers has to be tried, because it asks Windows for all programs of the computer.
- **The copy has no address to push to** since `add-project-copy`. Together with the blocked commands, a push fails in two ways.

## Risks / Trade-offs

- [Rules can be got around] → Say so before the start, notice damage after each session, and recommend a sandbox.
