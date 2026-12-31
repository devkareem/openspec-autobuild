## Context

See proposal.md. In the first build, order and checks were written by hand (docs/LESSONS.md, 12).

## Goals / Non-Goals

**Goals:** a plan that a person can judge in two minutes.

**Non-Goals:** the shortest total time, and building side by side.

## Decisions

- **An agent proposes, the program decides.** A read-only session reads all changes and gives a structured answer: what each change needs and why. The program adds the dependencies that follow from the specs, checks names and circles, and sorts. For equal places it keeps the order in which the changes were created. What the specs say comes from OpenSpec itself (`show --deltas-only`). It reads them only of a change whose proposal it likes, so it gets a copy with nothing but the specs, in which every change has the same proposal. When a session says the opposite of the specs, its need is left out, and the person is told.
- **The session reads a copy of the folder `openspec` that is thrown away,** without the archive and without the plan. In the project itself, the guard for sessions that only read would take back what the person edits meanwhile, and it refuses a project with worktrees. What the session read, its record and its answer are in the folder of the run, until the answer is in the plan. So an interrupted session goes on, what it left behind is stopped, and nobody pays twice when something goes wrong after it.
- **Everything is looked at anew after a session,** because the person can edit anything meanwhile. `approve` looks at it once more, and takes only a plan to which nothing would have to be added. So it does not matter when somebody edits something.
- **A session is asked only when a change is new in the plan.** So looking at the plan, checking it and approving it cost nothing. Of its answer, only the needs of and for new changes are taken, because the person has decided about the others.
- **One file, `openspec/autobuild.yaml`:** version, builder, order with needs and reasons, checks with command, time limit, "erases data" and what they can run side by side with, limits, protection level, and the ignored files and values that the person agreed to. The program adds single lines, and never writes a line of the person anew. The YAML library only reads the file and says where something stands. Written by the library, numbers, notes and spaces got another form or were lost. What came out is read again and has to say exactly what it should, and otherwise nothing is written. A new text goes into a file beside the old one and then takes its place, so the old one is never cut off.
- **What cannot be built keeps its place in the order,** and is named with its reason in a list of its own, `not_ready`. So the order of the person is not lost when a change is broken for an hour. What is finished stays in the file too, because it can have notes of the person. What the person does not want gets `leave_out: true`, because a change that is only taken out of the order would be new again.
- **Two things are left to the person:** a circle, and a change that stands before one that it needs. The program names the lines and changes nothing. When a session brings that about, its needs are written into the file first, so that the person can take one of them out. Only the specs can move a change that is there.
- **Approval is a fingerprint** of the plan and all planned changes, kept in the folder of the run and not in the project. A person approves in the terminal or through their agent, with `openspec-autobuild approve` and a short code that `plan` shows. The code is made from the fingerprints, so nobody approves something else than they have seen. There is one fingerprint for each file, so the program can name what changed. The ends of lines do not count, because Git changes them, and neither do hidden files, because editors and macOS leave them. What is behind a link counts. `add-build-loop` starts with `approvedPlan` of `src/build-plan`, which gives the plan or says why not.
- **The folder of the run** is `~/.openspec-autobuild/<short id>`, as in the design of `add-project-copy`. The short id comes from the path of the project (`src/run-folder`).
- **The format has all fields from the start,** also those that only a later change fills or uses. So a plan that somebody has written stays valid.

## Risks / Trade-offs

- [The agent names a need that is none] → It costs time and breaks nothing. The person sees the reason and can take it out.
- [The agent misses a need] → What follows from the specs is added by the program. The rest is in the plan that the person approves.
