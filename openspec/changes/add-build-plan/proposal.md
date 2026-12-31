## Why

Changes build on each other, but OpenSpec has no field that says so. A wrong order wastes hours. A person has to see and approve what will be built before a run works for days.

## What Changes

- Add `openspec-autobuild plan`. It proposes the order of all unfinished changes with a reason for each dependency.
- Save everything in `openspec/autobuild.yaml`, which a person can read and change.
- Start a run only from an approved plan.

Out of scope: finding and trying the commands that check the project (`add-plan-checks`), taking in a new plan while a run works (`add-build-loop`), questions about accounts, keys and open decisions (`add-questions-first`), and running the project live (`add-live-testing`). Until `add-plan-checks`, the person writes the checks into the file.

Depends on no open point.

## Capabilities

### New Capabilities
- `build-plan`: works out the order, the checks and the limits of a run, and lets a person approve them

### Modified Capabilities

None.

## Impact

`src/build-plan`, and a new file in the project of the person. Uses a read-only session to propose the order.
