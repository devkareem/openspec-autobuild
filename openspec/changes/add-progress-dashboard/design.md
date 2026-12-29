## Context

See proposal.md and docs/LESSONS.md, 5, 9, 10, 11, 15, 20, 21 and 25.

## Goals / Non-Goals

**Goals:** right in the first ten seconds, complete in ten minutes.

**Non-Goals:** a general tool for several runs or teams.

## Decisions

- **The page reads the files of the run and nothing else.** So it also works when the run has stopped or crashed, and cannot disturb it. Buttons do the same as the commands in the terminal.
- **One small server from Node itself,** on 127.0.0.1 with a random port and a random part in the address. It checks the `Host` and `Origin` of each call. Changes arrive as server-sent events.
- **Plain HTML, CSS and a little TypeScript.** No framework: there are three screens, for the run, for one change and for its pictures. Fonts and icons are in the package.
- **The report is Markdown** in the folder of the run, and a copy on the branch when the person wants that. The chosen pictures are files next to it, with links that work without the program. Report, page and `status` use the same data and the same words.
- **The first screen in this order:** state, what needs the person, pictures, changes. For each finished change it shows its first chosen picture, for the running one the newest. Small versions are made once, so the page stays fast with a thousand pictures.
- **The pictures of a change** are grouped by page, with the newest first. Filters for size and theme. A picture opens in full size with its caption, and a long one can be scrolled. A repaired problem shows its picture from before next to the one from after.
- **Approved designs.** The plan can name a folder with pictures of the design and the page that each one belongs to. When a session decides to build something differently, both pictures stand next to each other with its reason. The program does not compare them itself, because a design and a page are never the same in every point.
- **A picture is only a picture.** The server gives out PNG, JPEG and WebP files of the run's own list, looks at their content and not at their name, and gives out no SVG, because that can hold a program.
- **`status` cannot draw in a terminal.** It names caption and file of the newest and the chosen pictures, and the address of the dashboard. The JSON has the full list, so that an agent can show them.
- **No end time.** The first plan had a range from the shortest and longest time of one change. We tried this and a better method on the times of our first build, and the real time was above both ranges in 7 of 7 cases. The page shows the times of the finished changes, how many are left, and "probably not before". For that it draws as many finished times by chance as changes are left, many times over, and takes the value that 9 of 10 sums reach. On our numbers, this was never too late.
- **No guess from the number of problems,** such as "nearly done". One change had one serious problem in three reviews in a row, and four in the next.
- **"Needs you" is joined and sorted.** The same task from two places is one item. Each item says when it can be done: now, after the run, or before something that the plan names.
- **Text from sessions is shown as text** and never as HTML, because it can contain anything.

## Risks / Trade-offs

- [Beautiful pictures hide problems] → Problems and "Needs you" stand above the pictures, and a picture never counts as a test.
- [The page looks right but is old] → It shows the time of the last sign of life, and turns to "no sign of life" after a few minutes.
