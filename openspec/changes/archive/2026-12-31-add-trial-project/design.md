## Context

See proposal.md, and "What exists already" in docs/PRODUCT.md. This was the first part of `add-build-loop`. It needs nothing from the changes between, so it can be built next to them.

## Goals / Non-Goals

**Goals:** a build of this project takes minutes and not hours, and shows if a builder only looks finished.

**Non-Goals:** an example of good design, or a project that somebody uses.

## Decisions

- **The trial project** has three small changes: one alone, one that needs the first, and one with a trap that tests usually miss. It is a small web page with a server, without Docker.
- **The trap is a scenario of the spec that the obvious solution does not meet,** while all checks of the project pass. What it is stands in a file outside of `trial/`, because a session that builds the project must not read it.
- **`trial/` is a project of its own** with its own list of packages, and is copied to another folder before each try. So a try never changes this repository.
- **Conflux is tried in a Linux container of its own,** without installing it for the whole computer. It offers no program for Windows, and its agent may do everything, so it gets no folder of the computer. The container is removed afterward. It starts a real agent, so the owner allows this try or starts it.

## Risks / Trade-offs

- [The try of Conflux is unfair, because we know its weak places] → Write down what it did before what we think of it, with the version and the settings.
- [Conflux does not run on Windows] → It is tried on Linux in a container of our own, and docs/conflux-trial.md says what stops it on Windows.
- [Conflux refuses ordinary OpenSpec changes when it archives them] → The copy gets the additions that its documents ask for, by a small script before the start. This is written down as a part of the result.
- [The agent in the container reaches other programs of the computer through the network] → Docker does not stop that. So rules for the network of this container refuse every private address, and the agent in it cannot change them.
