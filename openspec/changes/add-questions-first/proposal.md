## Why

A run that stops on the first night because a key is missing is worth little. Most of what a build needs from a person can be known before it starts, if somebody reads all changes with this question in mind.

## What Changes

- Read every planned change before the start and collect what needs a person: open decisions, accounts, keys, files, devices, money.
- Ask all of it in one go, each with a recommended answer and what depends on it.
- Prove accounts, keys and tools with a harmless test before the start.
- Fix the list of what cannot be tested before the run begins.
- During the run, take the recommended answer for new questions, record it, and go on.

Out of scope: opening accounts or paying for something. The person does that.

Depends on no open point.

## Capabilities

### New Capabilities
- `questions-first`: collects everything a run needs from the person before it starts, and proves that it works

### Modified Capabilities

None. The answers become part of the approved plan of `build-plan`.

## Impact

`src/questions-first`, and more fields in `openspec/autobuild.yaml`.
