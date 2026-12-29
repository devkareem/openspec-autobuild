## Why

A person who left the computer alone for a day wants to know in ten seconds: is it running, how far is it, does it need me? After the run they want to see what was built, what was proven and what they have to look at.

In our first build, the sessions took hundreds of pictures, and the owner did not know that they existed. Pictures answer "what was built?" faster than any text.

## What Changes

- Add a dashboard: a page on this computer that shows the run while it works.
- Show pictures on the first screen: the newest one of the running change, and one of each finished change.
- Show each change with its pictures, reviews, problems, decisions and evidence.
- Show what differs from an approved design, with both pictures.
- Put everything that needs the person in one place.
- Stop, continue and retry from the page.
- Write a report at the end that can be read without the program, with the chosen pictures.
- Give `openspec-autobuild status` the same words and the same pictures.

Out of scope: sending pictures or anything else away from the computer, following a run from another computer or phone, and messages. They are under "Later" in docs/PRODUCT.md.

Depends on no open point.

## Capabilities

### New Capabilities
- `progress-dashboard`: shows a run while it works, on this computer only
- `run-report`: tells after a run what was built, what was proven and what is left for the person

### Modified Capabilities

None. `build-loop` has `status` already. What it says about pictures is described in `run-report`.

## Impact

`src/progress-dashboard`, `src/run-report`. A small local web server while the dashboard is open.
