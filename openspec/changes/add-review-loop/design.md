## Context

See proposal.md and docs/LESSONS.md, 1, 2, 3, 10, 20 and 26.

## Goals / Non-Goals

**Goals:** reviews that find real problems and end at some point.

**Non-Goals:** several reviewers at the same time. One good review after the other found enough. More can be added when the numbers show a need.

## Decisions

- **Severity has fixed meanings.** *Must*: a spec or task is not met, data leaks or is lost, a crash, a dead end, a test that proves nothing. *Should*: it works, but a person would notice. *Could*: polish.
- **Limits in the plan, with these starting values:** eight reviews, a step back from the third, a new session after the fifth, five rounds for failed checks, one second try. Four reviews were too few in the first build. With eight, one change still got stuck.
- **A structured answer** with a schema, so that nobody has to read a text to know what was found.
- **The builder's session is continued for repairs,** because it knows the code, but only up to the fifth review with serious problems. Twice a change got stuck after many rounds in one session, and twice a new session with the same work needed only one or two more reviews. Two cases are few, so look at this value again with the numbers of the trial builds.
- **What a new session gets:** the work, the problems of all reviews, the shared causes that were found, and the decisions with their reasons. Not the conversation.
- **Which change is next after one got stuck:** the stuck one itself, when more than half of the unfinished changes wait for it. Otherwise the others go first.
- **When kept work conflicts,** a session first brings both sides together. Building again from the start throws away days, so it is the last way.
- **A problem has one state:** open, repaired and reviewed, repaired and not reviewed again, or refused with a proof. The state is set by the program and not by the session.
- **The same builder reviews by default.** The plan can name another one as the reviewer when `add-codex-builder` is there.
- **Rules for a reviewer of any project** live in the prompt. Rules for one project, such as "never show another person's data", come from its own documents and the plan.

## Risks / Trade-offs

- [A reviewer always finds something] → Only problems with steps count, and small ones get one round.
- [A reviewer finds nothing because it is lazy] → The answer has to name what it did for each scenario. An empty list without that is asked again once.
