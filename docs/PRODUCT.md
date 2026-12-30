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
5. **Follow.** A local dashboard shows the progress, pictures of what was built, the problems, the decisions and what is left for you. `status` in the terminal and your coding agent say the same in a few lines.
6. **Take over.** The result is a branch in your repository. You look at it and merge it.

## What it promises

- Every finished change passed checks that the program ran itself, and a review by a session that did not build it.
- You can see the proof: which tests ran, what the reviewer did, and pictures of the running project. A few chosen pictures for each finished change are on the first screen, in the status and in the report.
- What was not tested is listed, with the reason.
- Your files, your current branch and your other programs stay as they are.

## What it does not promise

- **No bugs.** In our first build, the first review found serious problems in 7 of 9 changes after all checks had passed. A review can miss things too.
- **An end time.** One change took an hour and another one 36. Every forecast that we tried on our own numbers was too low.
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
| Picture | A screenshot of the running project with its caption, page, size, theme and time |
| Chosen picture | One of up to six for a finished change. The program takes it again itself after the last check |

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
| Pictures | On the first screen, in the status and in the report, not only on the page of a change | In our first build there were hundreds, and the owner did not know |
| Website | GitHub Pages, in `site/` of the same repository. It explains a run with animated scenes in an isometric 3D view, drawn as SVG | Free, no server of our own, and the documents have one source. A 3D engine would be slower and harder to read aloud |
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
| 2 | `set-up-github` | A private repository on GitHub, with checks on Windows, macOS and Linux | 1 |
| 3 | `add-agent-sessions` | Run Claude Code without a person, through limits and crashes | 1 |
| 4 | `add-codex-sessions` | Run a session with Codex too, under the same contract | 3 |
| 5 | `add-website-scenes` | The website with the documents, and animated 3D scenes that explain a run | 2 |
| 6 | `add-safe-workspace` | Own copy, protection levels, only own programs are stopped | 2, 3 |
| 7 | `add-build-plan` | Order, checks and approval in one file | 1, 6 |
| 8 | `add-build-loop` | Build, check, fix, archive and commit each change | 7 |
| 9 | `add-review-loop` | Independent reviews, stuck changes and second tries | 8 |
| 10 | `add-live-testing` | Use the running project like a person, with evidence | 9 |
| | **Stop: build the trial project and one real project** | | |
| 11 | `add-questions-first` | Ask everything before the start, and prove accounts and keys | 7, 10 |
| 12 | `add-progress-dashboard` | The local dashboard and the written report, with pictures. `status` shows them too | 9, 10 |
| 13 | `add-agent-skill` | Start it from every agent that OpenSpec supports | 11, 12 |
| 14 | `add-codex-builder` | Codex as the builder or the reviewer of a run | 4, 6, 9 |
| 15 | `add-website` | The front page with real pictures and numbers, published on GitHub Pages | 2, 5, 12, 13 |
| 16 | `prepare-first-release` | Install with one command, on three systems, with documents. Last look before anything becomes public | 14, 15 |

Changes that do not need each other can be built at the same time. `add-codex-sessions` and `add-website-scenes` were cut out of two later changes for this.

## Open points for the owner

Only a small part is needed early: an account for the private repository of `set-up-github` (point 5). `add-codex-sessions` needs Codex, installed and signed in by the owner (point 4), and `add-website-scenes` needs a look at two drafts. Nothing else stops the changes before the stop.

| # | Question | Recommendation |
|---|---|---|
| 1 | Which license? | Decided on 2026-12-30: MIT, like OpenSpec |
| 2 | Which name? | Keep `openspec-autobuild` for now. We found no rule about using the name OpenSpec, so ask its makers before publishing |
| 3 | Go on alone, or help Conflux? | Decide after trying it, see above |
| 4 | May a tool like this start a person's own Claude Code with their subscription? | The terms do not answer it clearly, see docs/FACTS.md. Ask Anthropic before publishing. For own use nothing changes |
| 5 | Where is it published, and by which account? | Decided on 2026-12-30: in a public repository of the owner's own account, so that tests on three systems are free and the main branch can be protected. The package is decided with `prepare-first-release` |
| 6 | Which address does the website get? | The free one of GitHub Pages at first. A domain of its own can follow, and only one setting changes |

## Later

Not planned yet: the website in more languages, independent changes side by side, more builders, messages to a phone when something needs you, following a run from another computer, building in the cloud, live tests on phone simulators.

Messages and following a run from elsewhere matter more than we thought: the owner of our first build was away and asked for the state three times in one day. They need a service or an account, so they come after the first release. Until then, a person can ask their agent to send them the chosen pictures.
