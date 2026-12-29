## Context

See proposal.md and docs/LESSONS.md, 6, 7, 14, 15 and 24.

## Goals / Non-Goals

**Goals:** a person who opens the evidence believes the result, or sees at once what is wrong.

**Non-Goals:** a test framework of our own. Lasting live tests are written with the tools of the project and are ordinary checks.

## Decisions

- **The program starts the project, not the session.** So it knows that the project runs, owns its processes and can stop them. A session may start it again through one command of the program.
- **Three kinds in the plan: `web`, `command`, `service`.** A project can have more than one. Everything else is "needs a person".
- **`playwright-core` with a browser of the computer** (Chrome or Edge). Nothing is downloaded. The session gets a small helper that opens a page, takes a picture and saves the steps.
- **Evidence lives in the folder of the run** and not in the project. The archive of the change gets the text without pictures.
- **A picture is taken through the helper,** because only then its data is complete. The helper asks for a caption and the page or scenario. It adds size, theme, time and the commit by itself, and writes all of it into one list, `pictures.json`. The name of a file means nothing. Pictures that a session takes in another way are kept as "without a caption" and never chosen.
- **Chosen pictures are taken by the program.** The session names up to six and leaves the steps that lead to each. After the last check, the program repeats these steps with the finished version. So they are a proof and not a claim, and they never show an older state without saying so.
- **The finished build is used, not the development server,** where the plan names a command for it. In our first build, the development server ran out of memory four times.
- **Secrets are looked for in the text of the page** before a picture is taken, because nobody can search a picture afterward.
- **Space.** The first build made 916 pictures with 76 MB for nine changes, so all can stay until the copy of the run is removed. The chosen ones move to the report and stay.
- **Test data.** The plan says how to sign in with test people and where local mail arrives. Keys that a test needs are test keys.

## Risks / Trade-offs

- [Pictures show private data] → Live tests use test people only, and evidence stays on the computer.
- [The steps to a chosen picture break with the next change] → They are only used once, right after the last check. Lasting steps belong into the live tests of the project.
- [Live testing is slow] → Only the pages that a change touches are used in its review. The whole project is used once at the end.
