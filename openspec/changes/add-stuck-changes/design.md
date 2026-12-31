## Context

See proposal.md and docs/LESSONS.md, 2 and 26.

## Goals / Non-Goals

**Goals:** one difficult change costs its own time and nothing else.

**Non-Goals:** more than one second try without the person.

## Decisions

- **One second try,** also when a change got stuck because of failed checks and not because of a review.
- **Which change is next after one got stuck:** the stuck one itself, when more than half of the unfinished changes wait for it. Otherwise the others go first.
- **When kept work conflicts,** a session first brings both sides together. Building again from the start throws away days, so it is the last way.

## Risks / Trade-offs

- [Others are built on a state without the stuck change, and its work no longer fits] → A session brings both together, and the kept work stays in any case.
