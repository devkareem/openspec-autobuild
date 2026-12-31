## Context

See proposal.md. The website itself, its pages for the documents and the scenes are there since `add-website-scenes` and `add-scene-movement`, with example words and numbers. What cflx.dev has on such a page is in docs/FACTS.md.

## Goals / Non-Goals

**Goals:** after two minutes, a visitor can say what the program does, if it is for them, and what it does not promise.

**Non-Goals:** a second documentation, a show of effects.

## Decisions

- **Words come from the program.** The names of states and steps in a scene are read from the same list as in the dashboard, and no longer from the examples. Numbers in a scene come from a recorded run of the trial project.
- **Each step of a scene is compared with the finished program** before the site is published, because it was drawn from the plan.
- **Pictures** come from the chosen pictures of a real run of the trial project. The build of the site compares their version with the version of the program.

## Risks / Trade-offs

- [The page promises more than the program does] → Every statement names its source in the documents, and a feature that is only planned is marked.
- [GitHub writes down the address of each visitor] → We cannot change that, and the site says so in one sentence.
