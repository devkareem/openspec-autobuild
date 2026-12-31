## Why

The program has to know how a project is checked, because every project does that differently. When a check already fails before anything was built, or when it erases a database, the person has to know that before the run and not in the middle of it.

## What Changes

- Find the commands that check the project, run each one once, and show what already fails.
- Mark commands that erase data, and ask about each.
- Write the result into the plan.

Out of scope: the format of the plan, the order and the approval (`add-build-plan`), and running the project live (`add-live-testing`).

Depends on no open point.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `build-plan`: finds the checks of the project and tries them before the plan is approved

## Impact

`src/build-plan`. Runs commands of the project in its copy.
