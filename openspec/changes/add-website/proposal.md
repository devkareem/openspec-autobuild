## Why

`add-website-scenes` and `add-scene-movement` made a website that explains how a run works. It has no front page, its numbers are examples, and nobody can visit it. People decide in a few minutes if they let such a program onto their computer. They need one page that says what it does, what it looks like, what is proven and what is not.

## What Changes

- Front page: what it does, real pictures, start in a few commands, what is proven and what is not, safety, for whom it is and for whom not, results of our own builds, common questions.
- Take the words of the scenes from the program and their numbers from a recorded run.
- Publish the website for free with GitHub Pages from this repository.

Out of scope: the scenes and the pages for the documents (`add-website-scenes`, `add-scene-movement`), a domain of its own, more languages, a blog, videos, and a dashboard on the internet.

Depends on open points 1, 2, 5 and 6 of docs/PRODUCT.md. Without the answers, the website can be built and looked at on this computer, but not published.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `project-website`: gets its front page, and is published
- `explainer-scenes`: words and numbers come from the program

## Impact

`site/`, which is not part of the installed package, and one more workflow in `.github/`. Needs pictures from a real run of the trial project.
