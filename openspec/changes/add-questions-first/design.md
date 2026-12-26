## Context

See proposal.md and docs/LESSONS.md, 14. In the first build, a contradiction between two specs was only found by a review during the run.

## Goals / Non-Goals

**Goals:** a person answers in ten minutes and then can leave.

**Non-Goals:** perfect foresight. New questions will come up, and the run has a rule for them.

## Decisions

- **One read-only session for each change, then one across all of them.** The last one looks for contradictions and for the same question asked twice.
- **Four kinds:** *decision*, *access* (accounts, keys), *thing* (files, devices, people), *permission* (erasing data, protection level, money). Only decisions can be answered by a recommendation.
- **The questions are data.** The terminal and the skill in an agent show the same list. An agent asks them in its own way and gives back the answers as JSON.
- **Proofs are written by the session but run by the program,** after a check that they only read. A proof has a time limit, and its output is cleaned of secrets.
- **What can be looked up is not asked.** The program first looks at the documents of the project and at the computer.

## Risks / Trade-offs

- [Too many questions] → At most ten decisions are shown at first, sorted by how much depends on them. The rest takes the recommendation and can be opened.
- [A proof does harm] → Only commands from a short list of kinds, such as "read my own account", run without a question.
