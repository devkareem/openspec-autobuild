## Why

A run works for days on somebody's computer, next to their other projects. The person wants to go on working meanwhile, so a run needs a place of its own. And when something of the person goes down, they have to learn it at once. In our first build, containers of other projects were gone for a minute, and nobody noticed it for five hours.

## What Changes

- Work in a separate copy of the project, and bring results back as a branch.
- Pass on only the files and values that the person agreed to.
- Remove the copy on request, but never with work that is only there.
- Watch the containers and programs of others while a session runs, and pause the run when one went down.

Out of scope: blocked commands, the protection levels and stopping what a session started (`add-safe-workspace`), running the build on another computer or in the cloud, and finding commands that erase data (`add-plan-checks`).

Depends on no open point.

## Capabilities

### New Capabilities
- `safe-workspace`: keeps a run away from the person's files, programs and accounts

### Modified Capabilities

None.

## Impact

`src/safe-workspace`. Uses disk space for a second copy.
