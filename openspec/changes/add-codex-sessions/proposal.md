## Why

One builder ties everybody to one company, and hides which parts of the program only work with that agent. Codex can run without a person, has a sandbox on Windows itself, and is a good test of the contract. The earlier it is there, the less has to be changed when the contract is wrong.

## What Changes

- Run a session with Codex, under the same contract as with Claude Code.
- Show in the check before use if Codex is ready, what it cannot do, and what its maker says about signing in.
- Describe how to add another builder.

Out of scope: choosing the builder and the reviewer for a run, the protection levels, and a build with Codex (`add-codex-builder`). More than these two agents.

Depends on open point 4 of docs/PRODUCT.md in a second form: how Codex is signed in. The owner decided on 2026-12-30:

- Codex is used with the owner's ChatGPT plan, on the owner's computer only. The owner installs it and signs in before this change starts.
- It never runs on the test computers of GitHub. OpenAI advises against a ChatGPT login there for public repositories. Tests use recorded output.
- Sessions use it for the tiny tasks of 1.1, 2.3 and 4.1, and never read, copy or print the sign-in.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `agent-sessions`: Codex can run a session too

## Impact

`src/agent-sessions/codex` and docs/add-a-builder.md. Nothing else changes. If something has to, the contract was wrong and is corrected first.
