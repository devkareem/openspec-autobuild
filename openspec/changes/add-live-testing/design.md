## Context

See proposal.md and docs/LESSONS.md, 6, 7, 14 and 24.

## Goals / Non-Goals

**Goals:** a person who opens the evidence believes the result, or sees at once what is wrong.

**Non-Goals:** a test framework of our own. Lasting live tests are written with the tools of the project and are ordinary checks.

## Decisions

- **The program starts the project, not the session.** So it knows that the project runs, owns its processes and can stop them. A session may start it again through one command of the program.
- **Three kinds in the plan: `web`, `command`, `service`.** A project can have more than one. Everything else is "needs a person".
- **`playwright-core` with a browser of the computer** (Chrome or Edge). Nothing is downloaded. The session gets a small helper that opens a page, takes a picture and saves the steps.
- **Evidence lives in the folder of the run** and not in the project. The archive of the change gets the text without pictures.
- **The finished build is used, not the development server,** where the plan names a command for it. In our first build, the development server ran out of memory four times.
- **Secrets are looked for in the text of the page** before a picture is taken, because nobody can search a picture afterward.
- **Test data.** The plan says how to sign in with test people and where local mail arrives. Keys that a test needs are test keys.

## Risks / Trade-offs

- [Pictures show private data] → Live tests use test people only, and evidence stays on the computer.
- [Live testing is slow] → Only the pages that a change touches are used in its review. `add-live-pictures` uses the whole project once at the end.
