## Why

A session that cannot finish a change can make it look finished: it skips a test, rewords a task or changes what the spec asks. In our first build, eight tests could fail and still counted as passed, because the test tool tried them again by itself, and nobody noticed it for several changes.

## What Changes

- Catch shortcuts: changed specs, reworded tasks, skipped tests.
- Ask for a test for each scenario, and prove that it ran.
- Count a test that passed only in a second try of its tool as unreliable.

Out of scope: independent reviews (`add-review-loop`) and live tests (`add-live-testing`).

Depends on no open point.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `build-loop`: accepts a change only when what was asked is unchanged and each scenario has a proven test

## Impact

`src/build-loop`, and one more file with evidence in the folder of each change.
