## Why

This is the heart of the program: it takes the approved plan and builds one change after another. It checks the work itself, because a session that says "all tests pass" is only a claim.

## What Changes

- Add `openspec-autobuild start`, `status` and `stop`.
- Build each change in its own session, then run all checks outside of it.
- Send failed checks back, up to a limit.
- Catch shortcuts: changed specs, reworded tasks, skipped tests, scenarios without a test.
- Archive and commit each finished change.
- Go on after a stop, a crash or a restart of the computer.
- Add a small trial project, and first try Conflux on it.

Out of scope: independent reviews (`add-review-loop`) and live tests (`add-live-testing`). Until then, a finished change is shown as "built and checked, not reviewed".

Open point 3 (go on alone, or help Conflux) is decided with the result of task 1.2.

## Capabilities

### New Capabilities
- `build-loop`: builds the planned changes one after another and proves each with the project's own checks

### Modified Capabilities

None.

## Impact

`src/build-loop`, `src/prompts`, and `trial/` with the trial project.
