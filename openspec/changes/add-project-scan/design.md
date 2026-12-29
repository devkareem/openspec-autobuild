## Context

See proposal.md. OpenSpec already answers most questions with `list --json`, `status --json` and `validate --strict --json`.

## Goals / Non-Goals

**Goals:** a small program that starts fast, and one place that talks to OpenSpec.

**Non-Goals:** reading OpenSpec's files where its command line gives the answer.

## Decisions

- **Ask the command line of OpenSpec, not its code.** Its package offers functions too, but they can change with every version. All calls live in `src/openspec`, so a change in OpenSpec is corrected in one place.
- **Prefer the project's own OpenSpec** over the one of the computer, because the project was planned with it.
- **TypeScript, compiled with `tsc`, tested with Vitest.** No bundler: a command-line program does not need one. Arguments are read with Node's own `parseArgs`.
- **"Built but not proven" is a state of its own.** A person may have built a change by hand. It then only needs checks and a review.

- **Three questions at the same time:** `list`, `status --all` and `validate --strict`. Each knows something that the others do not (docs/FACTS.md). Each costs about as much as starting OpenSpec, so they do not wait for each other.
- **Windows starts OpenSpec of the computer through a batch file.** Its command line gives some characters a meaning, so only fixed words are passed on there, never a name from the project.

## Risks / Trade-offs

- [The JSON of OpenSpec changes] → Check its shape when it is read, and name the version in the error. Test against the oldest supported version, 2.0.0, and the one that this repository uses. A newer one is tried by hand and then becomes the one that is used.
