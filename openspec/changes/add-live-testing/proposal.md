## Why

Tests prove what somebody thought of. In our first build, all unit tests passed while adding a photo did not work in the browser. Only using the running app showed it. This step also gives the person something to look at: pictures and steps instead of a promise.

## What Changes

- Start the project as the plan says, and prove that it answers before a session uses it.
- Let the builder and the reviewer use it like a person: a web app in a real browser, a command in a terminal, a service with real requests.
- Keep pictures and steps as evidence for each change. Each picture says what it shows.
- Choose up to six pictures that show the result of a change, and have the program take them again itself from the finished version.
- Say what cannot be tested on this computer, and why.
- Check the project as a whole after the last change.

Out of scope: phone simulators, real phones and desktop apps. They are listed for the person. Showing the pictures is part of `add-progress-dashboard`.

Depends on no open point.

## Capabilities

### New Capabilities
- `live-testing`: starts the project and has each change used the way a person would use it, with evidence

### Modified Capabilities

None. `review-loop` hands the running project to the reviewer.

## Impact

`src/live-testing`. Uses Playwright with a browser that is already on the computer, only for projects with web pages.
