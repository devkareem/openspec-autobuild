## Why

A run works for days on somebody's computer, next to their other projects. In our first build, sessions took down Docker twice by accident, together with databases of other projects. After the first time we blocked the command that did it, and another one did the same a day later. That must not happen to anybody else.

## What Changes

- Work in a separate copy of the project, and bring results back as a branch.
- Block everything that leaves the computer: push, publish, deploy.
- Offer two protection levels, and say plainly what each one does not protect.
- Stop only programs that the run started, and notice when something else went down.
- Pass on only the files and values that the person agreed to.

Out of scope: running the build on another computer or in the cloud, and finding commands that erase data (`add-build-plan`).

Depends on no open point.

## Capabilities

### New Capabilities
- `safe-workspace`: keeps a run away from the person's files, programs and accounts

### Modified Capabilities

None.

## Impact

`src/safe-workspace`, and the settings that `agent-sessions` gives to the builder. Uses disk space for a second copy.
