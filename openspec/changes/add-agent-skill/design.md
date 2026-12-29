## Context

See proposal.md. OpenSpec offers 87 agents, each with its own folder, or the shared `.agents/skills`. We tested that OpenSpec keeps a foreign skill next to its own (docs/FACTS.md).

## Goals / Non-Goals

**Goals:** no list of agents to look after.

**Non-Goals:** commands of our own for each agent. Agents that show skills as commands will show this one too.

## Decisions

- **Look for `openspec-apply-change/SKILL.md`** in the project and in the person's home folder, and write next to it. Where OpenSpec is, the agent can read skills. This works for new agents without a change.
- **The name is `openspec-autobuild`.** It is not a name of OpenSpec, and it sorts next to them.
- **The skill is thin.** It calls the program and explains its JSON. All rules are in the program, so a weak agent cannot skip one.
- **Pictures.** The skill gets the list from `status --json`, shows the chosen ones when the agent can show pictures, and otherwise gives the address of the dashboard and the folder. An agent that opens a picture sends it to the company of its model, as with every file that it reads. The skill never uploads one to another place by itself.
- **Approval.** The program gives the plan a short code that is shown to the person. Starting from an agent needs that code from the person. This stops accidents. It cannot stop an agent that wants to cheat, and the documents say so.
- **Detached start.** The run is its own process with its own log, not a child of the agent. On Windows it must also survive when the agent ends its job, which task 2.1 tries first.
- **A marker with a fingerprint** in the skill shows if a person changed it.

## Risks / Trade-offs

- [Agents differ in how they read skills] → Try the skill by hand in at least five agents, and publish which ones were tried.
