## Why

Some changes do not get finished within the limits. In our first build that happened twice, once after 28½ hours. In both cases a new session went on with the saved work and needed only one or two more reviews. So a stuck change must neither stop the others nor lose its work.

## What Changes

- Keep the work of a stuck change on a branch of its own, and go on with the changes that do not need it.
- Try it once more later, or at once when most others wait for it.
- Bring its work together with what was finished since.

Out of scope: the reviews and their limits (`add-review-loop`), and showing stuck changes on a page (`add-progress-dashboard`).

Depends on no open point.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `review-loop`: a stuck change is set aside with its work and gets a second try

## Impact

`src/review-loop`, and one more branch for each stuck change in the copy of the run.
