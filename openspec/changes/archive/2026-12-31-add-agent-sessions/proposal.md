## Why

A build lasts for hours or days. In that time a coding agent reaches usage limits, loses its connection, crashes or goes silent. The program has to start sessions, follow them and bring them back without a person.

## What Changes

- Define what the program needs from any coding agent, in one contract.
- Add Claude Code as the first builder.
- Wait for usage limits, continue broken sessions, and stop silent ones.
- Keep a full log of each session, and a short line for each step.
- Add a scripted agent for tests, so that tests cost nothing and always do the same.

Out of scope: what sessions are told (`add-build-loop`, `add-review-loop`), protection of the computer (`add-safe-workspace`), other agents (`add-codex-builder`).

Open point 4 (starting a person's own Claude Code with their subscription) matters for publishing and not for this change.

## Capabilities

### New Capabilities
- `agent-sessions`: starts, follows, continues and ends sessions of a coding agent without a person

### Modified Capabilities

None.

## Impact

`src/agent-sessions`. Needs Claude Code on the computer for the trial, but not for the tests.
