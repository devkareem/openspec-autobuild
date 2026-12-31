## Context

See proposal.md. The facts about Codex in docs/FACTS.md were only read and never tried. While building, they were tried with version 0.180.0 and corrected.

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

- **The contract did not fit everywhere, so it was corrected first.** Each point only adds something, and Claude Code passes the same tests:
  - An agent tells its version, because the spec wants it in the record. Only Claude Code has it in its output.
  - An agent may not report a cost. Then it cannot keep a budget either, and the record has no number.
  - An agent may not say how long it waits for its service by itself.
  - A call may need a file, such as for a schema. It is made outside of the project and removed afterward.
  - The check before use says what an agent cannot do, and what its maker advises.
- **What the check does is the same for both agents** and in `product.ts`: find the program, compare its version and options, and run the tiny session. Each adapter adds only what is special.
- **What the variables of the terminal mean is the same for every agent** and in `terminal.ts`: which are secret, and which belong to an outer session. A session gets all variables, so an adapter that knows only its own would be wrong.
- **Another model of OpenAI decides what is allowed** (`auto-review`), like the auto mode of Claude Code. The sandbox stays as the person has set it, because the protection levels come later. A session that may only read gets the sandbox `read-only`. Where Codex has no sandbox, such as on Windows without a setting for it, that model can still allow a command that writes. So the comparison after the session is needed here too.

## Risks / Trade-offs

- [The contract does not fit] → It is corrected first, and Claude Code has to pass the same tests afterward.
- [Codex says only in words why a session ended] → The words are those of its own code, and most are recorded. A new text counts as an early end like any other, and the record shows it.
- [Other changes use the sessions at the same time] → What the contract offers to others stays, and a correction only adds to it.
