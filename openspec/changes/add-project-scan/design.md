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

## Risks / Trade-offs

- [The JSON of OpenSpec changes] → Check its shape when it is read, and name the version in the error. Test against the oldest supported and the newest version.
