## Context

See proposal.md. The format of a scene, the renderer, the look, the texts and the still pictures are there since `add-website-scenes`. The course on system design in docs/FACTS.md showed how movement explains something:

| What it does | Why it works | Here |
|---|---|---|
| Small dots travel along the lines between the objects | Movement shows who sends what to whom | A task, a problem and a finished change travel, each with its own shape |
| Back, next, a line with all steps, replay, pause, keys | The visitor sets the pace | The same |

We take the way of explaining and nothing else. Its drawings, texts, colors and code are not ours to use.

## Goals / Non-Goals

**Goals:** a visitor sees who sends what to whom, and never waits for the scene or has to hurry.

**Non-Goals:** a show of effects, a scene that can be turned with the mouse, sound.

## The short scenes

Each has three to five steps:

- **When a change gets stuck:** it goes onto a shelf with its work. Others go on, and a new session picks it up again.
- **When the agent has to wait:** a limit is reached, the scene goes quiet, a clock runs, and the same session goes on.
- **What stays outside:** your files, your branches and the containers of other projects stand outside of the wall. A push ends at the wall. When something outside goes down, the run stops and tells you.

## Decisions

- **A small program in the page moves things from one step to the next.** It shows the still picture of the chosen step at once, reads both places from the two still pictures, and lets the browser play the way (`element.animate`). So whatever stops a movement leaves the still picture. No library for animation.
- **A movement ends in the still picture of its step.** So there is one truth, and a test compares both.
- **A screen reader keeps the whole list.** Steps that are not shown are only cut away on the screen. Whoever uses the buttons hears the text of the chosen step.
- **JavaScript only adds the movement.** The page has the list of still pictures from the start. The scene takes its place when JavaScript is there and the visitor has not asked for less movement.

## Risks / Trade-offs

- [Too much movement tires] → Only the objects of a step move, once, for less than two seconds. After that, only travelers go on, and "pause" stops them.
- [It takes longer than planned] → The main scene comes first and is enough for the first release. The three short ones can follow.
- [A fast visitor breaks the scene] → Each click leads to a known state and not to the next movement, and random orders of clicks are tested.
