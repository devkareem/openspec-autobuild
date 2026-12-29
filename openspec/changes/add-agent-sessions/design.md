## Context

See proposal.md. Our first build ran Claude Code this way for days (docs/LESSONS.md, 8 and 13). It never met a usage limit or a lost connection, so what follows about them is planned and not tried. The flags are in docs/FACTS.md.

## Goals / Non-Goals

**Goals:** one contract that a second agent can fulfill without changes elsewhere. Tests without a real agent.

**Non-Goals:** using an agent's SDK. The person's installed program keeps their sign-in, settings and updates.

## Decisions

- **The contract is small:** check, start, continue, stop. Each session reports events (text, waiting, tool used), and ends with a result (ok, session id, text, structured data, cost, reason, kind of failure). Everything special about an agent stays in its own file.
- **Kinds of failure are named by the adapter:** limit, no money, lost session, refused, other. The first build searched for words in error texts everywhere. Here only the adapter does.
- **Trust `is_error` and not `subtype`.** Claude Code can report a limit as a "success" with an error flag.
- **The prompt goes through standard input,** because long command lines fail on Windows.
- **The environment is cleaned.** Variables of an outer agent session are removed, so that a run started from inside an agent does not look like a nested one. An API key is removed or kept as the plan says.
- **A scripted agent** plays a file of steps: write these files, say this, fail like that. It is an ordinary program that is started like a real agent, so the process handling is tested too.
- **Cost is what the agent reports.** Claude Code reports the cost of a continued session with everything before it (docs/FACTS.md). So the adapter gives back the cost of the session so far, and the program keeps the last number of each session and adds up only those. With a subscription this is not a bill, and no text calls it one.

## Risks / Trade-offs

- [An agent changes its output] → The adapter checks the shape, and unknown events are recorded and ignored.
- [Waiting for a limit takes days] → The wait is shown, has a maximum of 26 hours for each limit, and then the run pauses instead of failing.
