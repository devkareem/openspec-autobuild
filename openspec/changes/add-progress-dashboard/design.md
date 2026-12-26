## Context

See proposal.md and docs/LESSONS.md, 9, 10 and 11.

## Goals / Non-Goals

**Goals:** right in the first ten seconds, complete in ten minutes.

**Non-Goals:** a general tool for several runs or teams.

## Decisions

- **The page reads the files of the run and nothing else.** So it also works when the run has stopped or crashed, and cannot disturb it. Buttons do the same as the commands in the terminal.
- **One small server from Node itself,** on 127.0.0.1 with a random port and a random part in the address. It checks the `Host` and `Origin` of each call. Changes arrive as server-sent events.
- **Plain HTML, CSS and a little TypeScript.** No framework: there are two screens. Fonts and icons are in the package.
- **The report is Markdown** in the folder of the run, and a copy on the branch when the person wants that. Report and page use the same data and the same words.
- **The forecast** is the shortest and longest time for one change in this run, times the changes that are left. It is rough and says so.
- **Text from sessions is shown as text** and never as HTML, because it can contain anything.

## Risks / Trade-offs

- [The page looks right but is old] → It shows the time of the last sign of life, and turns to "no sign of life" after a few minutes.
