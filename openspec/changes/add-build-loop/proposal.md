## Why

This is the heart of the program: it takes the approved plan and builds one change after another. It checks the work itself, because a session that says "all tests pass" is only a claim.

## What Changes

- Add `openspec-autobuild start`, `status` and `stop`.
- Build each change in its own session, then run all checks outside of it.
- Send failed checks back, up to a limit.
- Archive and commit each finished change.
- Go on after a stop, a crash or a restart of the computer.
- Let the plan grow while a run works, without disturbing it.

Out of scope: catching shortcuts and proving each scenario (`add-build-proofs`), independent reviews (`add-review-loop`) and live tests (`add-live-testing`). Until then, a finished change is shown as "built and checked, not reviewed".

Starts only when the owner has decided open point 3 (go on alone, or help Conflux) with the result of `add-trial-project`.

## Capabilities

### New Capabilities
- `build-loop`: builds the planned changes one after another and proves each with the project's own checks

### Modified Capabilities
- `build-plan`: a plan can grow while a run works

## Impact

`src/build-loop` and `src/prompts`.
