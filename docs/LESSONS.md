# What the first build taught us

A script built the first changes of a real app without a person: a phone and web app with a database, 16 planned changes, on Windows with Claude Code. The numbers are from its log, from the evening of 2026-12-25 to 2026-12-29 at 11:00. In these 88 hours, 9 changes were finished, with 36 reviews. The build goes on, and this page is brought up to date once more when it ends.

It is one build of one project on one computer. Take the numbers as starting values and not as rules.

## Quality

| # | What happened | What follows | Change |
|---|---|---|---|
| 1 | In 7 of 9 changes, the first review found serious problems although every check had passed. Reviews reported 60 serious and 165 smaller problems in total, some more than once | A build without an independent review is not finished | `add-review-loop` |
| 2 | Two changes were given up: one after 4 reviews and 6½ hours, one after 8 reviews and 28½ hours. In both, a new session went on with the saved work and needed only 1 and 2 more reviews | Keep the work of a stuck change. Give a long change to a new session earlier, and not only after giving up | `add-review-loop`, `add-stuck-changes` |
| 3 | Fixing problems one by one brought new ones. Looking for what they had in common, and testing random sequences of steps, helped | Step back from the third review on | `add-review-loop` |
| 7 | By using the app itself, a session found that adding a photo did not work in the browser. All unit tests had passed | Use the running project, not only its tests | `add-live-testing` |
| 10 | The report called problems "left" that were already fixed. The owner could not tell | Say for each problem: open, fixed and reviewed, or fixed and not reviewed again | `add-review-loop`, `add-progress-dashboard` |
| 16 | Eight tests with random data could fail and still count as passed. The test tool started again by itself with new data, and the second try passed. Checks and reviews of earlier changes had not noticed it | A pass after a hidden second try is not a pass | `add-build-proofs` |
| 17 | A test with random data failed once in several hundred tries, and the app was right | Keep the data of a failed try, so that it can be repeated | `add-build-loop` |
| 20 | A session built a page differently from the approved design, for a good reason. It stood in one line of a log with more than a thousand | Show differences from what was approved first, with both pictures | `add-review-loop`, `add-progress-dashboard` |

## Safety

| # | What happened | What follows | Change |
|---|---|---|---|
| 4 | Sessions took down Docker Desktop twice, with the databases of two other projects. The first time it was `kill` in Git Bash. After `kill` was blocked, `timeout` in Git Bash did the same a day later, in the second in which it ran out. The likely reason: Git Bash finds the children of a program by number only, and Windows gives numbers out again. We could not repeat it on purpose | A list of forbidden words is never complete. Keep each session in a closed group of processes, and test every way to end a program | `add-safe-workspace` |
| 22 | The second time, everything was back after one minute, and nobody noticed it for five hours. Comparing before and after the session would have shown nothing | Watch while a session runs, and look at when a container was started | `add-project-copy` |
| 23 | A container of another project restarts by itself all the time, and did so months ago too | Know what was unstable before the run, and raise no alarm for it | `add-project-copy` |
| 5 | The run used the same local database as a person would, and emptied it again and again. What the owner did there would have been lost | Ask before a command that erases data. Say what the person should not do during the run | `add-plan-checks`, `add-progress-dashboard` |

## Time and cost

| # | What happened | What follows | Change |
|---|---|---|---|
| 6 | Live tests one at a time took 17 minutes, and four at a time 5. Then they grew with the app: from 11 seconds in the first change to 25 minutes in the ninth, and they ran up to 11 times for one change | Measure checks. Run the fast ones first and stop at a failure. Say in the plan which can run side by side | `add-build-loop`, `add-plan-checks` |
| 9 | Finished changes took between 1¼ and 36 hours, in this order: 1.3, 1.2, 3.9, 10.9, 12.1, 1.3, 11.0, 9.8 and 36.1. We looked back at forecasts from the times of this run, after 2 to 8 finished changes. The real time was above the highest value in all 7 cases, because the next long change is never in the numbers yet. The guesses told to the owner were too low as well | Show what was measured. Say "probably not before", and never name an end | `add-progress-dashboard` |
| 21 | One change had 1, 1, 3, 1, 1, 1, 4 and 1 serious problems in its first eight reviews. After the sixth, the owner was told that it was close | The number of problems does not say how close the end is. Do not guess | `add-progress-dashboard` |
| 13 | A continued session reports its cost with everything before it. The script added these numbers up and came to 2,113 dollars at API prices. Counted right, it was 655 dollars, between 11 and 199 for one change | Take only the last number of each session | `add-agent-sessions` |
| 8 | We expected usage limits and lost connections. In 84 session steps there was not one | Waiting and going on is still needed, but we have not seen it work for real. Do not claim it | `add-agent-sessions` |
| 24 | The development server ran out of memory four times during live tests. The finished build of the app did not | Test the finished build where the project has one | `add-live-testing` |

## The person

| # | What happened | What follows | Change |
|---|---|---|---|
| 15 | The sessions took 916 pictures while they tested. The owner knew nothing of them until they asked on the fourth day. To pick 15 good ones, somebody had to open them one by one, because a name like `fix9-390-light-2` does not say what it shows. Some showed an older state of a page | Pictures belong on the first screen, in the status and in the report. Each needs a caption, its page and its time, and a few good ones have to be chosen for each change | `add-live-pictures`, `add-progress-dashboard`, `add-agent-skill` |
| 19 | The owner asked for the state three times in one day, in the conversation with their agent, and wanted a few sentences | The status is as important as the dashboard, and says the same | `add-build-loop`, `add-agent-skill` |
| 11 | "Skipped" was shown for changes that were only waiting | Use words that say what will happen next | `add-progress-dashboard` |
| 25 | The list of what the owner has to do named many things twice, and did not say what could wait. One task would have been undone by the run | Name each thing once, with when it can be done | `add-progress-dashboard` |
| 14 | A person is needed for phones, accounts and money. A session cannot excuse itself from a test, because the list was fixed before the start | Fix that list in the approved plan | `add-questions-first` |
| 12 | Order and dependencies were written by hand. OpenSpec has no field for them | Work them out, check them, and let the person approve | `add-build-plan` |
| 18 | The owner answered two open questions during the run. That became a new change, which was added between two others. The program itself was repaired in the same way | Let a plan grow while a run works, and take in what is new only between two changes | `add-build-loop`, `prepare-first-release` |
| 26 | When a change got stuck that six others needed, the script went on with one that did not need it. With more changes in the same files, 28 hours of saved work could have stopped fitting | A stuck change that most others wait for gets its second try first | `add-stuck-changes` |
