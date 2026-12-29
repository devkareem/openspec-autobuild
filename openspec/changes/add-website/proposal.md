## Why

The program lets an agent work on somebody's computer for days. Nobody does that after reading a list of features. People need to see how the parts work together, what is checked, what can go wrong and what it looks like in the end. A text shows this badly, and a moving picture shows it well.

## What Changes

- Add a website that GitHub Pages publishes for free from this repository.
- Front page: what it does, real pictures, start in a few commands, what is proven and what is not, safety, for whom it is and for whom not, results of our own builds, common questions.
- A section "How it works" with animated 3D scenes that tell a run step by step, at the pace of the visitor.
- Show the documents of the repository as pages, from the same files.
- Work without tracking, without foreign servers, without movement and without a mouse.

Out of scope: a domain of its own, more languages, a blog, videos, and a dashboard on the internet.

Depends on open points 1, 2, 5 and 6 of docs/PRODUCT.md. Without the answers, the website can be built and looked at on this computer, but not published.

## Capabilities

### New Capabilities
- `project-website`: explains the program on the internet, honestly and for everybody
- `explainer-scenes`: shows a run as animated 3D scenes that a visitor steps through

### Modified Capabilities

None.

## Impact

`site/`, which is not part of the installed package, and one more workflow in `.github/`. Needs pictures from a real run of the trial project.
