## Context

See proposal.md. The facts about Codex in docs/FACTS.md were only read and never tried.

This was the first part of `add-codex-builder`. It needs only `add-agent-sessions`, so it can be built next to the plan and the loops, and shows early if the contract is right.

## Goals / Non-Goals

**Goals:** prove that the contract of `add-agent-sessions` is right.

**Non-Goals:** using every feature of Codex. Connecting its sandbox with the protection levels, which do not exist yet.

## Decisions

- **Try before writing.** The first task runs Codex by hand and records its output. The adapter is written from that and not from the documents.
- **On Linux only where the owner signed in.** A sign-in is never copied to another system or into a container. When nobody is signed in on Linux, the real tries happen on Windows only, the recorded output is tested on both, and evidence.md says what was not tried.
- **The same tests for both.** The tests of the contract run with the recorded output of each agent. A test that fits only one of them belongs to its adapter.
- **Prompts stay the same for all builders.** Only what an agent needs to know about itself, such as how it finds skills, is added by its adapter.
- **The command `builder` shows both agents.** There is no plan yet, so nothing is chosen here. An agent that is missing is no error as long as another one is ready.
- **What Codex does not report is said and not guessed,** such as a cost that is missing with some ways of signing in.

## Risks / Trade-offs

- [The contract does not fit] → It is corrected first, and Claude Code has to pass the same tests afterward.
- [Other changes use the sessions at the same time] → What the contract offers to others stays, and a correction only adds to it.
