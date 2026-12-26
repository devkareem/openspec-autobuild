# OpenSpec Autobuild

Working title. This page is the source of truth for scope, words and build order.

## In one sentence

You plan your OpenSpec changes and answer the open questions once. Autobuild then builds, tests and reviews them one after another while you are away.

## Who it is for

Somebody who has several OpenSpec changes planned and ready to apply, and a coding agent that can run without a person.

## How it is used

1. **Scan.** You type `/openspec-autobuild` in your coding agent, or run `openspec-autobuild` in a terminal. It lists the changes that are not finished.
2. **Questions.** It reads all of them and asks everything it can foresee in one go: open decisions, accounts, keys, commands that erase data. Each question comes with a recommended answer.
3. **Plan.** It shows the order with a reason for each step, the checks it will run, the protection level and the limits. You change what you want and approve it.
4. **Build.** Each change gets its own session. The program runs the checks itself. A new session reviews the result and uses the running project. Problems go back until no serious one is left.
5. **Follow.** A local dashboard shows the progress, the problems, the decisions and what is left for you.
6. **Take over.** The result is a branch in your repository. You look at it and merge it.

## What it promises

- Every finished change passed checks that the program ran itself, and a review by a session that did not build it.
- You can see the proof: which tests ran, what the reviewer did, and pictures of the running project.
- What was not tested is listed, with the reason.
- Your files, your current branch and your other programs stay as they are.

## What it does not promise

- **No bugs.** In our first build, the first review found serious problems in 3 of 4 changes after all checks had passed. A review can miss things too.
- **Never needing you.** Real phones, payments, store accounts and some decisions stay with a person.
- **Every agent as the builder.** Most agents that OpenSpec supports can start a run. Only those that can work without a person can build.

## Words

| Word | Meaning |
|---|---|
| Run | One unattended build of a plan, from start to end, also across restarts |
| Plan | The file `openspec/autobuild.yaml`: order, checks, answers and limits. It is part of the project |
| Builder | The coding agent that does the work, such as Claude Code |
| Session | One conversation with the builder |
| Check | A command that the program runs itself, such as the tests |
| Review | A new session that did not build the change, cannot edit it, and tries to prove it wrong |
| Problem | What a review found. *Must* breaks a spec, *should* is something a person notices, *could* is polish |
| Stuck | A change that did not get finished within the limits. Its work is kept, and others go on |
| Proof | Something the program ran or saw itself |

## Decided

| Topic | Decision | Reason |
|---|---|---|
| Form | An ordinary program, plus a small skill for each agent | A session ends at usage limits, crashes and full contexts, so it cannot look after itself for days. OpenSpec has no official way to add a command |
| First builder | Claude Code, then Codex | We have run it for days. A second one early keeps the design open |
| Order | One change at a time | Changes build on each other, and a database or port is often shared. Side by side can come later |
| Workspace | A separate copy of the project in the person's home folder | The person can go on working. A session cannot reach their branches |
| Result | A branch in the person's repository, never a push | They decide what is published |
| Settings | `openspec/autobuild.yaml`, without secrets | It can be read, changed and shared. We tested that OpenSpec leaves the file alone |
| Dashboard | A page on this computer only | No service, no account, nothing leaves the computer |
| Language | TypeScript on Node, one package | The same as OpenSpec, so nothing new has to be installed |

## What exists already

Looked at on 2026-12-26. We read their pages and did not try them.

- **Conflux** (`cflx`, MIT, version 0.7.0 of 2026-12-03, 29 stars) is the closest. It orders and runs all OpenSpec changes with Claude Code, OpenCode or Codex, judges them in an acceptance step, and has a dashboard in the terminal. Its pages do not mention a test in a real browser, questions before the start, or Windows.
- **Loki Mode** runs the project's tests itself, has several reviewers and a web dashboard. It starts from one OpenSpec change. Its license (BUSL-1.1) is not open source.

What we want to do better: all questions first, proof instead of claims, live tests, protection of the computer, and Windows.

**Before we build:** try Conflux on the trial project of `add-build-loop`. If it already does most of this well, helping that project is less work than a second one. The owner decides with the result.

## Build order

| # | Change | What it adds | Needs |
|---|---|---|---|
| 1 | `add-project-scan` | The program itself, and the list of changes that are left | |
| 2 | `add-agent-sessions` | Run Claude Code without a person, through limits and crashes | 1 |
| 3 | `add-safe-workspace` | Own copy, protection levels, only own programs are stopped | 2 |
| 4 | `add-build-plan` | Order, checks and approval in one file | 1, 3 |
| 5 | `add-build-loop` | Build, check, fix, archive and commit each change | 4 |
| 6 | `add-review-loop` | Independent reviews, stuck changes and second tries | 5 |
| 7 | `add-live-testing` | Use the running project like a person, with evidence | 6 |
| | **Stop: build the trial project and one real project** | | |
| 8 | `add-questions-first` | Ask everything before the start, and prove accounts and keys | 4, 7 |
| 9 | `add-progress-dashboard` | The local dashboard and the written report | 6, 7 |
| 10 | `add-agent-skill` | Start it from every agent that OpenSpec supports | 8, 9 |
| 11 | `add-codex-builder` | The second builder | 3, 6 |
| 12 | `prepare-first-release` | Install with one command, on three systems, with documents | 10, 11 |

## Open points for the owner

Nothing here stops the first seven changes.

| # | Question | Recommendation |
|---|---|---|
| 1 | Which license? | MIT, like OpenSpec. The community list of OpenSpec needs an open-source license |
| 2 | Which name? | Keep `openspec-autobuild` for now. We found no rule about using the name OpenSpec, so ask its makers before publishing |
| 3 | Go on alone, or help Conflux? | Decide after trying it, see above |
| 4 | May a tool like this start a person's own Claude Code with their subscription? | The terms do not answer it clearly, see docs/FACTS.md. Ask Anthropic before publishing. For own use nothing changes |
| 5 | Where is it published, and by which account? | Decide with `prepare-first-release` |

## Later

Not planned yet: independent changes side by side, more builders, messages to a phone when something needs you, following a run from another computer, building in the cloud, live tests on phone simulators.
