## Context

See proposal.md. The community list of OpenSpec needs a public repository, an open-source license and documents about the use with OpenSpec (docs/FACTS.md).

## Goals / Non-Goals

**Goals:** a stranger gets a good result with the trial project in half an hour.

**Non-Goals:** many users at once. A small first version with a few testers comes first.

## Decisions

- **npm, because OpenSpec is there.** The version starts at 0.1.0, and the documents call it a trial version.
- **Tests on three systems** use the scripted agent, so they need no key. Trial builds with real agents are done by hand and written down with date, version and result, also the bad ones.
- **The history can be published only when it is clean.** If a private name is found in it, the public repository starts with a new history. This is easier than rewriting.
- **The first sentence of the safety page** says that the program lets an agent run commands on the computer for hours.

## Risks / Trade-offs

- [People trust it too much] → The report and the documents name what is not proven, and give the numbers of our own trials.
- [Agents and OpenSpec change every week] → A weekly test with the newest versions of both, and a list of versions that were tried.
