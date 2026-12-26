## Why

Before anything can be planned, a person has to know which changes are left and which of them are ready to be built. This change also creates the program that everything else is added to.

## What Changes

- Create the command `openspec-autobuild` with help, a version and clear errors.
- Add `openspec-autobuild scan`. It lists every unfinished change with its state, its progress and what stops it.
- Give the same answer as JSON, for agents and scripts.

Out of scope: working out the order (`add-build-plan`), and changing anything in the project.

Depends on no open point.

## Capabilities

### New Capabilities
- `project-scan`: finds the unfinished changes of a project and says if they can be built

### Modified Capabilities

None.

## Impact

First code of the repository: `src/cli`, `src/project-scan`, tests, lint and types. Needs OpenSpec in the project or on the computer.
