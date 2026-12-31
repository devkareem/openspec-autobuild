## Why

`add-codex-sessions` made Codex run a session. A whole run with it needs more: a choice in the plan, the same protection, and the proof that the result is checked and reviewed as strictly as with Claude Code. Two agents also make a better review, because a reviewer from another maker does not share the habits of the builder.

## What Changes

- Let the plan name the builder.
- Let the plan name a different agent for reviews than for building.
- Connect the sandbox of Codex with the protection levels.
- Build the trial project with Codex, and with both agents together.

Out of scope: running a session with Codex (`add-codex-sessions`), and more than these two builders.

Depends on no open point. How Codex is signed in was decided for `add-codex-sessions`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `agent-sessions`: more than one agent can build, and building and reviewing can use different ones

## Impact

`src/agent-sessions/codex`, and two fields in the plan. No change in the loops. If one is needed, the contract was wrong and is corrected first.
