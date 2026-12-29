## Different from the plan

- design.md asked for tests against the newest OpenSpec. The tests use 2.0.0 and 2.4.2, the one of this repository. Version 2.5.0 came out on the day of this work. It was tried by hand and gave the same answers, but the skills in this repository were made with 2.4.2. design.md now says so.
- TypeScript is 6.0.3 and not 7, because the lint rules for types do not support 7 yet.

## Decisions

- The oldest supported OpenSpec is 2.0.0: the first version of the present main version, and it gives all answers that a scan needs. 1.8.0 does not.
- The program without a command does a scan, because docs/PRODUCT.md describes it that way.
- A change that is ticked completely and has an error is "not ready". It could not be checked or archived, and its ticks are still shown.
- A change is ready when OpenSpec would let an agent start: the files that its schema asks for before the work, at least one task, and no error in strict validation. A missing design.md alone does not stop a change that already has tasks, the same as in OpenSpec.
- Warnings of strict validation count as errors, because OpenSpec itself calls such a change invalid.
- "Built but not proven" also has a reason and a next step in the list and in the JSON, so that nobody takes a tick for a proof.
- When a scan is not possible, `--json` gives the sentence and the next step as JSON too. Exit codes: 0 worked, 1 cannot scan, 2 wrong command.
- Changes from an OpenSpec store elsewhere are not listed as those of the project. The message names the folder of the store, where a scan works.
- OpenSpec is started with its telemetry and its search for updates turned off, because nothing about a run is sent anywhere.
- The scan starts programs only from full folders in PATH. Windows would look into the current folder first, where a project could put its own "git".
- A folder name that could run as a command is never written into a command. The next step is to rename the folder.
- The rule "import only the index.ts of another capability" is a small lint rule in eslint.config.js, so no further package is needed.
- `src/messages` and `src/programs` hold what more than one capability uses: sentences for a person, and starting other programs.
- The tests run side by side with fixed limits. Each has a folder of its own, and nothing repeats itself after a failure.
- When another program crashes, the message takes the line that names the error. Node shows the place in the code first and marks it with a line of ^, so what stands before that mark is passed over.
- The columns of the list count how wide a letter is in a terminal: two for East Asian letters and emoji, one for the rest. A small list of these letters is enough, so no package is needed. A few terminals show rare emoji in another width.

## Checked live

- Scanned this repository: 14 changes, all "ready" at that time.
- Scanned a project with ten awkward changes, with real installations of OpenSpec 2.0.0 and 2.5.0: broken YAML, unknown schema, empty folder, only a proposal, no specs, no tasks, a folder that only holds other changes, a warning, a hidden folder, and a name with spaces, an accent, & and %. Both versions gave the same list, and each reason was right.
- Did the printed next steps, such as `npx openspec instructions tasks --change emptydir` and `npx openspec validate warn --strict`. They worked and showed the same error.
- Installed OpenSpec 2.4.2 with npm into a temporary folder and put it into PATH: found as the one of the computer, in a folder with spaces, an accent, & and %.
- Tried OpenSpec 1.17.0 (too old), a folder without a project, a broken config.yaml, a store that does not exist, and a real store: one sentence and a next step each time, exit code 1.
- Started it from PowerShell with the output into a file, from a folder below the project, in a network folder, and with a reader that stops after three lines.
- Broke the program in 14 ways in temporary copies, such as listing archived changes, ignoring errors, writing a file, or printing more than JSON. The tests or lint noticed each one.
- In the first test run, some tests started OpenSpec directly without turning its telemetry off. An anonymous event with the name of a command and the version may have reached its makers. It is off for all tests now, and a test checks that the scan turns it off.
- After the first review: let OpenSpec crash at its start, with a missing package, and only at the question "list". Each message now ends with the reason, such as "Error: The disk is full". A change named `Ünï-計画` stands in line with the others.
- Broke four more things in temporary copies: files that a change may skip, both ways to find the reason of a crash, and the width of the columns. The tests noticed each one.

## Needs the owner
