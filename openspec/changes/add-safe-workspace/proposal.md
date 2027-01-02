## Why

In our first build, sessions took down Docker twice by accident, together with databases of other projects. After the first time we blocked the command that did it, and another one did the same a day later. That must not happen to anybody else. `add-project-copy` notices such damage, and this change prevents it as far as that is possible.

## What Changes

- Block everything that leaves the computer: push, publish, deploy.
- Offer two protection levels, and say plainly what each one does not protect.
- Stop only programs that the run started.
- Let a run start with a real agent, which `add-build-loop` refuses until now, and make up for the real runs of `add-build-loop`, `add-build-proofs` and `add-review-loop`.

Out of scope: the copy of the project and noticing damage (`add-project-copy`), running the build on another computer or in the cloud, and finding commands that erase data (`add-plan-checks`).

Depends on no open point. Its tests stop programs on purpose, so nothing else is built at the same time, also not by another project on the same computer.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `safe-workspace`: gets protection levels, blocked commands and a closed group of processes for each session

## Impact

`src/safe-workspace`, the settings that `agent-sessions` gives to the builder, and the start of a run.
