## Why

Single parts can pass all their tests while a whole build fails. We need one small project on which every version of the program builds something from start to end, and on which results can be compared. It also answers an open question early: Conflux does something close to our plan. If it already builds this project well, helping it is less work than a second program.

## What Changes

- Add a small trial project with three planned changes and a trap.
- Try Conflux on a copy of it, and write down what it does.

Out of scope: building the trial project with our own program (`add-build-loop`).

Open point 3 (go on alone, or help Conflux) is decided with the result of task 2.1.

## Capabilities

### New Capabilities
- `trial-project`: a small project with planned changes, on which a whole build can be tried

### Modified Capabilities

None.

## Impact

`trial/`, which is not part of the installed package, and docs/conflux-trial.md. The try of Conflux starts a real agent with the plan of the owner.
