## Context

See proposal.md. The facts about Codex in docs/FACTS.md were only read and never tried.

## Goals / Non-Goals

**Goals:** prove that the contract of `add-agent-sessions` is right.

**Non-Goals:** using every feature of Codex.

## Decisions

- **Try before writing.** The first task runs Codex by hand and records its output. The adapter is written from that and not from the documents.
- **The sandbox of Codex** is used for the protection level "sandbox", also on Windows, when the forbidden write of `add-safe-workspace` fails as it should.
- **Prompts stay the same for all builders.** Only what an agent needs to know about itself, such as how it finds skills, is added by its adapter.

## Risks / Trade-offs

- [The sandbox blocks local databases or browsers] → Record what the trial project needs, and open only that in the plan.
