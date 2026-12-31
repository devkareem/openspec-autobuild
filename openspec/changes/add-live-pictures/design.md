## Context

See proposal.md and docs/LESSONS.md, 15.

## Goals / Non-Goals

**Goals:** six pictures are enough to see what a change added, and each one is true.

**Non-Goals:** comparing pictures pixel by pixel.

## Decisions

- **A picture is taken through the helper,** because only then its data is complete. The helper asks for a caption and the page or scenario. It adds size, theme, time and the commit by itself, and writes all of it into one list, `pictures.json`. The name of a file means nothing. Pictures that a session takes in another way are kept as "without a caption" and never chosen.
- **Chosen pictures are taken by the program.** The session names up to six and leaves the steps that lead to each. After the last check, the program repeats these steps with the finished version. So they are a proof and not a claim, and they never show an older state without saying so.
- **Space.** The first build made 916 pictures with 76 MB for nine changes, so all can stay until the copy of the run is removed. The chosen ones move to the report and stay.

## Risks / Trade-offs

- [The steps to a chosen picture break with the next change] → They are only used once, right after the last check. Lasting steps belong into the live tests of the project.
- [The last check finds something in a change that is long finished] → It is repaired with a test like any other problem, and the report names it.
