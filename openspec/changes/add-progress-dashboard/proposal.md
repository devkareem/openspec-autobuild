## Why

A person who left the computer alone for a day wants to know in ten seconds: is it running, how far is it, does it need me? After the run they want to see what was built, what was proven and what they have to look at.

## What Changes

- Add a dashboard: a page on this computer that shows the run while it works.
- Show each change with its reviews, problems, decisions and evidence.
- Put everything that needs the person in one place.
- Stop, continue and retry from the page.
- Write a report at the end that can be read without the program.

Out of scope: following a run from another computer or phone, and messages. They are under "Later" in docs/PRODUCT.md.

Depends on no open point.

## Capabilities

### New Capabilities
- `progress-dashboard`: shows a run while it works, on this computer only
- `run-report`: tells after a run what was built, what was proven and what is left for the person

### Modified Capabilities

None.

## Impact

`src/progress-dashboard`, `src/run-report`. A small local web server while the dashboard is open.
