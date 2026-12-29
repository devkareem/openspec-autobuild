## Why

Changes build on each other, but OpenSpec has no field that says so. A wrong order wastes hours. The program also has to know how this project is checked, because every project does that differently.

## What Changes

- Add `openspec-autobuild plan`. It proposes the order of all unfinished changes with a reason for each dependency.
- Find the commands that check the project, run each one once, and show what already fails.
- Mark commands that erase data, and ask about each.
- Save everything in `openspec/autobuild.yaml`, which a person can read and change.
- Start a run only from an approved plan.
- Let the plan grow while a run works, without disturbing it.

Out of scope: questions about accounts, keys and open decisions (`add-questions-first`), and running the project live (`add-live-testing`).

Depends on no open point.

## Capabilities

### New Capabilities
- `build-plan`: works out the order, the checks and the limits of a run, and lets a person approve them

### Modified Capabilities

None.

## Impact

`src/build-plan`, and a new file in the project of the person. Uses a read-only session to propose the order.
