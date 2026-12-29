## Why

People who use OpenSpec work in their coding agent and not in a second program. They should start autobuild there, next to the OpenSpec commands that they know, whatever agent they use.

## What Changes

- Add `openspec-autobuild init`. It puts one skill next to the skills of OpenSpec, for every agent that is set up.
- The skill leads through scan, questions, plan and start, and answers "how far is it?" and "can I see it?" later.
- Let the run go on when the agent is closed.
- Update and remove the skill cleanly.

Out of scope: building with more agents (`add-codex-builder`). An agent that cannot build can still start a run with one that can.

Depends on no open point.

## Capabilities

### New Capabilities
- `agent-skill`: starts and follows a run from any coding agent that OpenSpec supports

### Modified Capabilities

None.

## Impact

`src/agent-skill` and `skill/`. Writes one folder for each place where OpenSpec keeps its skills.
