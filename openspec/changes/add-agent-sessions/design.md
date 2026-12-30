## Context

See proposal.md. Our first build ran Claude Code this way for days (docs/LESSONS.md, 8 and 13). It never met a usage limit or a lost connection, so what follows about them is planned and not tried. The flags are in docs/FACTS.md.

## Goals / Non-Goals

**Goals:** one contract that a second agent can fulfill without changes elsewhere. Tests without a real agent.

**Non-Goals:** using an agent's SDK. The person's installed program keeps their sign-in, settings and updates.

## Decisions

- **The contract is small:** check, start, continue, stop. Each session reports events (text, waiting, tool used, and working for what has nothing to show), and ends with a result (ok, session id, text, structured data, cost, reason, kind of failure). Everything special about an agent stays in its own file.
- **Kinds of failure are named by the adapter:** limit, no money, lost session, refused, other. A service that is busy or cannot be reached counts as a limit, because it passes by itself too. After "no money" and "refused" the run pauses, because only a person can help. The first build searched for words in error texts everywhere. Here only the adapter does. Claude Code gives a usage limit and a used-up budget the same name, so there the adapter has to look at the words.
- **Trust `is_error` and not `subtype`.** Claude Code can report a limit as a "success" with an error flag.
- **The prompt goes through standard input,** because long command lines fail on Windows.
- **The environment is cleaned.** Variables of an outer agent session are removed, so that a run started from inside an agent does not look like a nested one. An API key is removed or kept as the plan says.
- **The task is told again with each continue.** So it is right also when the agent ended before it had saved the task, and there is only one way to continue.
- **What belongs to a session** is found by the number of the parent and the start time, and looked up every five seconds while a session runs. The system helps to find a program whose parent has ended: on Linux by a limit that has no effect and that nobody can take off, on macOS by a variable, and on Windows by a job object. This one has no limits and ends nobody. It only tells who belongs to the session. An agent gets its task only when it is in there. A program is ended by its own number, and only when that number still has the same start time. When something is not certain, it is left alone.
- **A session has ended only when everything has ended that it started.** Otherwise a program could work beside the next session, or change the project after a read-only session was compared. What is still there when the agent ends is stopped, and the record names it. When nobody can tell if everything has ended, the run stops and says so. It does not go on with a guess, and a read-only session is not compared as long as something can still write.
- **A project is one folder of files, and `.git` is one of them.** For a read-only session, the program does not know commits, branches, stashes, a merge or settings. It keeps a complete copy of all files before, also of the store of all commits, looks at all of them after, and makes them as they were. A link is never followed, so nothing outside of the folder can be reached. So nothing has to be put back in a way of its own, nothing can be forgotten, and nobody has to ask if something is lost. A review of a repository with 800 MB of commits needs about 8 seconds for this, and that much room on the disk while it runs.
- **Only the state before a session decides what may be changed after it.** A session can leave anything behind, also a repository without `HEAD` or another folder in the place of the project. So it is settled before the session what is only known by its name, which is what Git ignores, and that is never touched. When another folder is in the place of the project, the program changes nothing.
- **What nobody knows is said, and never guessed.** An ignored file that cannot be read is no difference and no "unchanged" either: the record names it. What kind a link has is asked of Windows, and not concluded from where it leads. A record that cannot be read is not replaced by what is still in the memory.
- **A question to Git has no side effects.** Git is only asked what it ignores, before the session, and afterward for new files. `git status` would start the filters of a repository for that, so also a program that a session has left behind. `git ls-files` and `git check-ignore` do not. After a session, no answer means that nothing new is ignored. So putting back never depends on Git.
- **A step has one way out.** From the moment in which the run belongs to this program and its record was read, whatever goes wrong pauses the run, with the reason in the record and in the result. When the record cannot be read, nothing is written at all, and the step is refused. What is put back is written down before it happens, so the next start knows it too.
- **A read-only session needs a repository of its own.** With several worktrees, nobody could tell who changed a branch. So the program refuses that and names `git clone --no-hardlinks`. The copy of `add-safe-workspace` has to be such a clone. Without that option, a local clone shares the files of its commits with the original (docs/FACTS.md), and a session could damage both.
- **The job object of `add-safe-workspace`** can build on this one (`src/agent-sessions/windows.ts`). That change needs one that also ends everything in it.
- **The program can end at any time.** So everything that is needed to tidy up is on the disk before: the project as it was before a read-only session (the folder `before`), and the programs of the running session (`running.json`), written again every five seconds. The next start of the run stops what is left, compares the project, and only then goes on.
- **One program at a time works on a run.** It takes the run with `running.json` for the whole step, also while it waits for a limit or after a crash. A second start stops and names the program that has the run. If that program is gone, the next one takes over.
- **Secrets are replaced in one place,** the run, and before anything else is done with a text. Half of a value cannot be found, and neither can one whose signs were changed. So adapters pass on the words of an agent as they are.
- **Silence is no output at all.** Claude Code prints a line every 30 seconds while a command runs. So a command that hangs is not silence, and ends by the time limit of the agent itself. When the agent says that it waits for its service, silence counts again from the time at which it wanted to go on.
- **A command `builder`** shows the check before use. Without it, nobody could see the first two requirements before `add-build-plan`.
- **A scripted agent** plays a file of steps: write these files, say this, fail like that. It is an ordinary program that is started like a real agent, so the process handling is tested too.
- **Cost is what the agent reports.** Claude Code reports the cost of a continued session with everything before it (docs/FACTS.md). So the adapter gives back the cost of the session so far, and the program keeps the last number of each session and adds up only those. The part of a session that was stopped is missing in that number, and the record says so. With a subscription this is not a bill, and no text calls it one.

## Risks / Trade-offs

- [An agent changes its output] → The adapter checks the shape, and unknown events are recorded and ignored.
- [Waiting for a limit takes days] → The wait is shown, has a maximum of 26 hours for each limit, and then the run pauses instead of failing.
