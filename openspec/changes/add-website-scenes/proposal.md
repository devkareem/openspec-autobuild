## Why

The program lets an agent work on somebody's computer for days. Nobody does that after reading a list of features. People need to see how the parts work together, what is checked and what can go wrong. A text shows this badly, and a picture shows it well. The drawing is a lot of work, and it does not need the finished program, so it can be done next to it.

This is the first of two parts. Each step of a run becomes a still picture with its text. That already explains a run, and it is what a visitor without movement or JavaScript sees later too.

## What Changes

- Set up the website in `site/`, with checks of its own.
- Show the documents of the repository as pages, from the same files.
- Add a section "How it works" that tells a run step by step, with a 3D picture and a short text for each step.
- Write the texts of all four scenes.
- Work without tracking, without foreign servers, without JavaScript and without a mouse.

Out of scope: movement, the controls and the three short scenes (`add-scene-movement`), and the front page, numbers and pictures from a real run, and publishing (`add-website`). Until then the website can only be built and looked at on this computer. A domain of its own, more languages, a blog, videos, and a dashboard on the internet.

Depends on no open point. The owner decided on 2026-12-30 that the session chooses the look from its two drafts. Both are kept for the owner, and the look can still be changed.

## Capabilities

### New Capabilities
- `project-website`: explains the program on the internet, honestly and for everybody
- `explainer-scenes`: shows a run as 3D pictures that tell it step by step

### Modified Capabilities

None.

## Impact

`site/`, which is not part of the installed package, and one more job in the checks of `.github/`.
