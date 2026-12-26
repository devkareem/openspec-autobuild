# What the first build taught us

A script built the first changes of a real app without a person: a phone and web app with a database, 15 planned changes, on Windows with Claude Code. The numbers are from its log of 2026-12-25 and 2026-12-26, when 4 changes were finished.

| # | What happened | What follows | Change |
|---|---|---|---|
| 1 | In 3 of 4 changes, the first review found serious problems although every check had passed. Reviews reported 23 serious problems in total, some more than once | A build without an independent review is not finished | `add-review-loop` |
| 2 | One change was given up after 4 reviews and 6½ hours, with two serious problems left. Seven others could not start. A second try with the saved work needed one review | Keep the work of a stuck change, and go on with it. Allow more reviews | `add-review-loop` |
| 3 | Fixing problems one by one brought new ones. It ended when a session had to look for what the problems had in common, and tested random sequences of steps | Step back from the third review on | `add-review-loop` |
| 4 | A session most likely stopped Docker by accident, with a process id that meant another program. Databases of other projects were down for two minutes | Protect the computer, and stop only own programs. Notice when something else went down | `add-safe-workspace` |
| 5 | The run used the same local database as a person would | Ask before a command that erases data | `add-build-plan` |
| 6 | Live tests one at a time took 17 minutes. Four at a time took 5. Two failures were mistakes in a test and not in the app | Measure checks, and tell a flaky test from a broken app | `add-build-loop` |
| 7 | By using the app itself, a session found that adding a photo did not work in the browser. All unit tests had passed | Use the running project, not only its tests | `add-live-testing` |
| 8 | Usage limits and lost connections are normal in a run of days | Wait and go on, never give up a change for that | `add-agent-sessions` |
| 9 | The time was guessed too low several times. Finished changes took between 1¼ and 11 hours of work | Estimate only from what this run measured, and show a range | `add-progress-dashboard` |
| 10 | The report called problems "left" that were already fixed. The owner could not tell | Say for each problem: open, fixed and reviewed, or fixed and not reviewed again | `add-review-loop`, `add-progress-dashboard` |
| 11 | "Skipped" was shown for changes that were only waiting | Use words that say what will happen next | `add-progress-dashboard` |
| 12 | Order and dependencies were written by hand. OpenSpec has no field for them | Work them out, check them, and let the person approve | `add-build-plan` |
| 13 | The agent reported between 30 and 100 dollars for each change, at API prices. We did not check if a continued session counts its earlier cost again | Check it before a limit on money depends on it | `add-agent-sessions` |
| 14 | A person is needed for phones, accounts and money. A session cannot excuse itself from a test, because the list was fixed before the start | Fix that list in the approved plan | `add-questions-first` |
