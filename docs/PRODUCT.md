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
| VS Code | An extension after the first release. It shows the page of the dashboard and does not replace it | Not everybody uses VS Code, a run goes on without an editor, and the screens would be web pages there too |
| Pictures | On the first screen, in the status and in the report, not only on the page of a change | In our first build there were hundreds, and the owner did not know |
| Website | GitHub Pages, in `site/` of the same repository. It explains a run with animated scenes in an isometric 3D view, drawn as SVG | Free, no server of our own, and the documents have one source. A 3D engine would be slower and harder to read aloud |
| Language | TypeScript on Node, one package | The same as OpenSpec, so nothing new has to be installed |

## What exists already

Looked at on 2026-12-26. We read their pages, and tried only Conflux, on 2026-12-31. What it did is in docs/conflux-trial.md.

- **Conflux** (`cflx`, MIT, version 0.7.0 of 2026-12-03, 29 stars) is the closest. It orders and runs all OpenSpec changes with Claude Code, OpenCode or Codex, judges them in an acceptance step, and has a dashboard in the terminal. Its pages do not mention a test in a real browser, questions before the start, or Windows.
- **Loki Mode** runs the project's tests itself, has several reviewers and a web dashboard. It starts from one OpenSpec change. Its license (BUSL-1.1) is not open source.

What we want to do better: all questions first, proof instead of claims, live tests, protection of the computer, and Windows.

**Conflux was tried before we build the loop.** It built the trial project well and fast, in the wrong order, and changed the plan to finish. The owner decided on 2026-12-31 to go on alone. What we learn from it is in docs/conflux-trial.md.

## Build order

| # | Change | What it adds | Needs |
|---|---|---|---|
| 1 | `add-project-scan` | The program itself, and the list of changes that are left | |
| 2 | `set-up-github` | A repository on GitHub, with checks on Windows, macOS and Linux | 1 |
| 3 | `add-agent-sessions` | Run Claude Code without a person, through limits and crashes | 1 |
| 4 | `add-codex-sessions` | Run a session with Codex too, under the same contract | 3 |
| 5 | `add-website-scenes` | The website with the documents, and a run told in 3D pictures | 2 |
| 6 | `add-scene-movement` | The pictures move at the pace of the visitor, and three short scenes | 5 |
| 7 | `publish-website` | The website on GitHub Pages, new after each change that passed | 5 |
| 8 | `add-trial-project` | A small project to try every build on, and the try of Conflux | 1 |
| 9 | `add-project-copy` | Own copy, results as a branch, and a watch over the programs of others | 2, 3 |
| 10 | `add-build-plan` | Order and approval in one file | 1, 3 |
| 11 | `add-plan-checks` | Find the checks of a project, try them, and ask before one erases data | 9, 10 |
| 12 | `add-build-loop` | Build, check, fix, archive and commit each change | 4, 8, 9, 11 |
| 13 | `add-build-proofs` | No shortcuts, and a proven test for each scenario | 12 |
| 14 | `add-review-loop` | Independent reviews until no serious problem is left | 12 |
| 15 | `add-stuck-changes` | Go on without a stuck change, and try it once more | 14 |
| 16 | `add-safe-workspace` | Protection levels, blocked commands, only own programs are stopped | 9, 13, 14 |
| 17 | `add-live-testing` | Use the running project like a person, with evidence | 13, 14, 16 |
| 18 | `add-live-pictures` | Pictures that prove the result, and a last check of the whole | 15, 17 |
| | **Stop: build the trial project and one real project** | | |
| 19 | `add-questions-first` | Ask everything before the start, and prove accounts and keys | 11, 18 |
| 20 | `add-progress-dashboard` | The local dashboard and the written report, with pictures. `status` shows them too | 15, 18 |
| 21 | `add-agent-skill` | Start it from every agent that OpenSpec supports | 19, 20 |
| 22 | `add-codex-builder` | Codex as the builder or the reviewer of a run | 4, 13, 14, 16 |
| 23 | `add-website` | The front page with real pictures and numbers | 6, 7, 20, 21 |
| 24 | `prepare-first-release` | Install with one command, on three systems, with documents. Last look before anything becomes public | 22, 23 |
| | **The first release** | | |
| 25 | `add-vscode-extension` | The run in the status bar and a side panel of VS Code, and its results in the editor | 20, 24 |

Changes that do not need each other can be built at the same time. Large ones were cut into parts for this, and because a small change needs fewer reviews. `add-safe-workspace` is built alone, because its tests stop programs on purpose. So it waits until nothing else runs on the computer that could be hurt. The changes before it are built with a scripted agent only, and it then makes up for their real runs.

## Open points for the owner

Only a small part is needed early: an account for the private repository of `set-up-github` (point 5). `add-codex-sessions` needs Codex, installed by the owner and signed in with their ChatGPT plan. Nothing else stops the changes before the stop.

| # | Question | Recommendation |
|---|---|---|
| 1 | Which license? | Decided on 2026-12-30: MIT, like OpenSpec |
| 2 | Which name? | Keep `openspec-autobuild` for now. We found no rule about using the name OpenSpec, so ask its makers before publishing |
| 3 | Go on alone, or help Conflux? | Decided on 2026-12-31: go on alone. Conflux built the trial project well and fast, but it changed a planned spec and dropped a planned change to finish, and it has no Windows, no questions before the start and no real browser. See docs/conflux-trial.md |
| 4 | May a tool like this start a person's own Claude Code with their subscription? | The terms do not answer it clearly, see docs/FACTS.md. Ask Anthropic before publishing. For own use nothing changes |
| 5 | Where is it published, and by which account? | Decided on 2026-12-30: in a public repository of the owner's own account, so that tests on three systems are free and the main branch can be protected. The package is decided with `prepare-first-release` |
| 6 | Which address does the website get? | Decided on 2026-12-31: the free one of GitHub Pages, https://devkareem.github.io/openspec-autobuild/. It is published since then, before the first release. A domain of its own can follow, and only one setting changes |
| 7 | Where is the VS Code extension published, and by which account? | Only needed for `add-vscode-extension`. First as a file with each release, then in the store of VS Code and in Open VSX, both with accounts of the owner |

## Later

Not planned yet: the website in more languages, independent changes side by side, more builders, messages to a phone when something needs you, following a run from another computer, building in the cloud, live tests on phone simulators.

Messages and following a run from elsewhere matter more than we thought: the owner of our first build was away and asked for the state three times in one day. They need a service or an account, so they come after the first release. Until then, a person can ask their agent to send them the chosen pictures.
