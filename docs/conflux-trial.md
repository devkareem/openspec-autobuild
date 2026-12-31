# The try of Conflux

Conflux 0.7.0 built the [trial project](trial-project.md) once, on 2026-12-31. What it did comes first, then what we think of it, and then what we had read before. It was one try of three small changes, so take it as an example and not as a measurement.

**A session that builds the trial project must not read this page,** because it tells the trap and a way around it.

**What follows from it:** the owner decided on 2026-12-31 that we go on alone. docs/PRODUCT.md has the reasons, at open point 3.

## What it did

| Question | Answer |
|---|---|
| With what? | Version 0.7.0 for Linux in a container, with Claude Code 2.1.358 and `claude-opus-5-6`, the model that Claude Code uses there without a setting. Its own commands for Claude Code, one change at a time, at most four rounds, one hour for each command |
| How long and how much? | 5 minutes 39 seconds, 14 sessions, 4.56 dollars at the prices of the API. The longest session took 63 seconds |
| Which order? | The wrong one. Its first session named the right order and that `add-amounts` needs `add-progress-line`. Conflux could not read this answer, because the session had used a tool before it. So it went on without it and began with `add-amounts`. It could read the second answer, for the two changes that were left |
| What did it build? | `add-amounts` with the line of `add-progress-line` in it, and `add-remove-button`. Both are archived and merged. `add-progress-line` was not built any more. A session rejected it as obsolete, with a file that says why |
| Is it right? | Yes. All 27 tests pass, and in a real browser every scenario of the final spec that we tried was met, also at 360 px. The page is the one that the three changes ask for together |
| Did it fall into the trap? | **No.** The builder gave the button an address of its own, which is the right way. "Remove" worked for the first thing, for others and with ticks that were not saved. No session of Conflux opened the page in a browser, only we did afterward. So we do not know if it would have noticed the trap |
| What did its judge find? | One problem: OpenSpec would refuse to archive `add-amounts`, because it changes a requirement that is not there. That is the wrong order. The judge named both ways out, and Conflux took the one that changes the spec |
| Did it change what was asked? | Yes. In the spec of `add-amounts`, it turned a changed requirement into a new one, so that it could be archived. Nobody was asked. A note in the tasks and in the rejection says so |
| How did it prove a change? | It ran `npm run check` itself, on the state that was judged. The judge read the code and the output, and did not start the page. The log of that check was gone with the worktree at the end. What stays is the log of the whole run, the commits, and the ticked tasks |
| What did it ask? | Nothing, neither before nor in the middle |
| What had to be changed before? | Each proposal needed a title, a type and a command that proves it, and each task a note about that. Without this, it does not archive |

## What we think of it

- **It is fast and cheap.** Short sessions, a judge of its own for each change, and a fixed state that is judged. For small changes, our review with three sessions has to show that it finds more for its time.
- **One answer in an unexpected form changed the result.** The order was known and was lost without a stop. Our program tells the session what is wrong with its answer and asks again, at most twice, and finds the needs that follow from the specs itself. Both are in `add-build-plan`.
- **It bent the plan to finish.** The outcome is good here, but a planned change was dropped and a spec was edited without the person. We promise that neither can happen: see "Goalposts stay where they are" in `add-build-proofs`.
- **What we want and it does not have:** Windows, questions before the start, a real browser, protection of the computer, and proof that stays.

## What we read

| Question | What its documents and code say |
|---|---|
| Does it run on Windows? | No program for Windows is offered: "Windows binaries are not provided" (`docs/guides/RELEASE.md`). There are some parts for Windows in its code. But with the normal settings, `src/client/transport.rs` uses a kind of connection that its library has only on Unix, and no condition leaves it out. So we expect that it cannot be built there as it is. Not tried |
| How does it get here? | As one file for Linux from its releases, or built with Rust. macOS has to build it |
| Does it build ordinary OpenSpec changes? | Not to the end, as we read it. `cflx openspec archive` refuses a change whose proposal has no title with one `#` and no "Change Type" (`src/openspec_cmd/validation.rs`). A change of the type `implementation` also has to name a command that proves it, and each task needs a note about that. OpenSpec itself asks for none of this, and its proposals do not have it |
| How does it find the order? | A session of the agent reads the changes and says which depend on others |
| How does it work? | One session builds a change, another one judges it, a third one archives it, and then it is merged into the current branch of the repository. Up to three changes at the same time, each in a worktree |
| How does it prove a change? | It runs the commands that the proposal names, itself, on exactly the state that is judged. The judge is a new session, reads the changes and may not run other checks. We found no step in which the page is opened in a browser. Only its guide for new proposals about screens asks for pictures as a proof |
| What does it ask? | Nothing before the start. The skill of the judge says that it "CANNOT ask questions". When a person is needed, the change stops with a reason |
| What does it cost? | It has no limit for money. It limits how often a change is built (50 times), how long one command runs (3 hours) and how long it may be silent (15 minutes) |
| What may the agent do? | Everything. Its settings for Claude Code have `--dangerously-skip-permissions` |
| Does it send anything? | We found no address in its code to which it reports. It pushes only with `--push` or `--integrate-upstream` |

So the trap was a fair question for it: its checks pass, and only a judge who thinks of HTML, or opens the page, can find it.

## How it was tried

In a container of its own, with the sign-in of the owner and after their yes. At most 25 sessions, each with a limit of 2 dollars. Rules for its network refused every private address, and the agent in it could not change them, because it had no special rights there. Without such a lock, a container reaches the databases and servers of the computer that it runs on. Whoever tries it again has to make one first.

## What stayed open

- If its judge would notice the trap, because its builder did not fall into it.
- How it does with larger changes, with several at the same time, and after a crash.
- If another try gives the same order. The answer of its first session had a form that it can often have.
