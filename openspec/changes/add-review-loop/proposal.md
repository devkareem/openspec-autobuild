## Why

In our first build, the first review found serious problems in 7 of 9 changes after every check had passed. One change needed ten reviews and a new session before it was right. A build without this step is not finished.

## What Changes

- Review each change with a new session that did not build it and cannot edit it.
- Send problems back, and review again until no serious one is left.
- From the third review on, look for the shared cause first. From the fifth on, a new session takes over.
- Keep a record of every decision that was made without the person.

Out of scope: going on with other changes when one gets stuck, and its second try (`add-stuck-changes`), using the running project (`add-live-testing`) and showing all this on a page (`add-progress-dashboard`). Until `add-stuck-changes`, a run stops when a change is not finished within the limits, and its work stays in the copy.

Depends on no open point.

## Capabilities

### New Capabilities
- `review-loop`: lets an independent session try to prove each change wrong, and repeats until no serious problem is left

### Modified Capabilities

None. `build-loop` gets a step between the checks and the archive.

## Impact

`src/review-loop` and new prompts. A run takes longer and uses more of the person's plan with the agent.
