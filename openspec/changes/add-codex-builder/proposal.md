## Why

One builder ties everybody to one company, and hides which parts of the program only work with that agent. Codex can run without a person, has a sandbox on Windows itself, and is a good test of the contract.

## What Changes

- Add Codex as the second builder, with the same contract as Claude Code.
- Let the plan name a different agent for reviews than for building.
- Describe how to add another builder.

Out of scope: more than these two builders.

Open point 4 matters here in a second form: OpenAI recommends an API key for automation, and advises against a ChatGPT login for public repositories.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `agent-sessions`: more than one agent can build, and building and reviewing can use different ones

## Impact

`src/agent-sessions/codex`. No change in the loops. If one is needed, the contract was wrong and is corrected first.
