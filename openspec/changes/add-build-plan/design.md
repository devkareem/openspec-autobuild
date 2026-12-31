## Context

See proposal.md. In the first build, order and checks were written by hand (docs/LESSONS.md, 12).

## Goals / Non-Goals

**Goals:** a plan that a person can judge in two minutes.

**Non-Goals:** the shortest total time, and building side by side.

## Decisions

- **An agent proposes, the program decides.** A read-only session reads all changes and gives a structured answer: what each change needs and why. The program adds the dependencies that follow from the specs, checks names and circles, and sorts. For equal places it keeps the order in which the changes were created.
- **One file, `openspec/autobuild.yaml`:** version, builder, order with needs and reasons, checks with command, time limit, "erases data" and what they can run side by side with, limits, protection level, and the ignored files and values that the person agreed to. Comments and order of the file stay when it is written again, so a YAML library that keeps them is needed.
- **Approval is a fingerprint** of the plan and all planned changes, kept in the folder of the run and not in the project. A person approves in the terminal or through their agent.
- **The format has all fields from the start,** also those that only a later change fills or uses. So a plan that somebody has written stays valid.

## Risks / Trade-offs

- [The agent names a need that is none] → It costs time and breaks nothing. The person sees the reason and can take it out.
- [The agent misses a need] → What follows from the specs is added by the program. The rest is in the plan that the person approves.
