## Context

See proposal.md. The adapter and the check before use are there since `add-codex-sessions`.

## Goals / Non-Goals

**Goals:** a run with Codex, or with both agents, that gives the same guarantees.

**Non-Goals:** using every feature of Codex.

## Decisions

- **The sandbox of Codex** is used for the protection level "sandbox", also on Windows, when the forbidden write of `add-safe-workspace` fails as it should.
- **The record of the run is the measure.** It has the same parts with each agent, and everything that is shown to a person is made from it.
- **The advice on signing in** comes from the check before use, which runs before each start. It is not written a second time.

## Risks / Trade-offs

- [The sandbox blocks local databases or browsers] → Record what the trial project needs, and open only that in the plan.
