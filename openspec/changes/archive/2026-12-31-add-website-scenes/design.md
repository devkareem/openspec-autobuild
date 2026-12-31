## Context

See proposal.md. Two websites were looked at on 2026-12-29, and the details are in docs/FACTS.md:

- **cflx.dev**, the site of Conflux, for what such a page contains. It explains its steps in five boxes with text, and has no picture of how the parts work together.
- **designedtoscale.app**, a course on system design, for how it explains. This is what our scenes learn from.

## What we take from the course

| What it does | Why it works | Here |
|---|---|---|
| Objects stand on tiles on a floor, seen from above at an angle | One look shows what is a place and what is a thing in it | The same way of looking, with our own objects |
| One step at a time, with a title, two or three sentences and "what changed" | Nobody has to understand everything at once | The same |
| Counters above the scene | The effect of a step becomes a number | Finished changes, reviews, problems found, problems repaired |

We take the way of explaining and nothing else. Its drawings, texts, colors and code are not ours to use.

## Goals / Non-Goals

**Goals:** after two minutes, a visitor can say what a run does, who checks the work and what happens when something goes wrong.

**Non-Goals:** movement, which `add-scene-movement` adds, a second documentation, a show of effects, a scene that can be turned with the mouse.

## The main scene

| # | Step | What happens |
|---|---|---|
| 1 | Your project | Planned changes lie as a stack on the tile of your project |
| 2 | Scan | A light goes over the stack. What is ready lights up |
| 3 | Questions first | All cards with questions fly to you at once, and the answers come back |
| 4 | Your plan | The changes line up in their order, with lines for what needs what. You put your mark on it |
| 5 | A copy to work in | The project is copied onto a tile with a wall. Yours stays as it is |
| 6 | Build | A session takes the first change into the copy |
| 7 | The program checks | The change goes through the gates. One stays closed, and the change goes back to be repaired |
| 8 | Somebody else reviews | A second session behind glass uses the running project, finds a problem, and sends it back. The counters go up |
| 9 | Finished, with pictures | The change moves onto your branch, and its picture appears on the dashboard |
| 10 | You are back | The dashboard shows what is built, what is proven and what needs you. You take the branch over |

A still picture shows the end of its step. Where something goes from one place to another, an arrow shows the way, and the thing stands where it arrives. At step 7 the change stands in front of the closed gate, and the arrow leads back to the session.

The texts of the three short scenes are written here too, because all texts have to fit together. What these scenes tell is in the design of `add-scene-movement`, which draws them.

## Decisions

- **The scenes are SVG in an isometric view, and not a 3D engine.** The course does it like that too, only that its devices are pictures and ours are drawn. It stays sharp at every size, works on old phones, its text can be selected and read aloud, and a still version costs nothing. What it cannot do is turn the scene by hand, and that is not planned.
- **A scene is data:** objects with place, size and label, lines, travelers, counters, and for each step what is there and what the text says. A small renderer of our own turns it into a drawing and sorts it from back to front. What the step is about has color, and everything else is plain paper. The lines and travelers are in the data from the start, so that `add-scene-movement` only has to move them.
- **Every step is drawn as a still picture when the site is built.** The section is a list of pictures and texts, without JavaScript. The still pictures are the test of the renderer too.
- **On a phone** the scene is above the text and shows only the part around the objects of the step, so labels stay readable. This is a second still picture of the same scene, and CSS chooses between both.
- **Each thing has one whole tile for itself.** So its place on the floor and its height are enough for the order from back to front. A wall or the dashboard is made of several things.
- **Words and numbers of the scenes stand in one file of `site/`.** Most of the program does not exist yet, so they are examples there and are marked as such. `add-website` takes them from the program and from a recorded run, and nothing else has to change.
- **A step names its requirements** by the name in `openspec/specs`, or in `openspec/changes` when they are only planned: everything in the program that its text tells about. From that the site also knows which steps to mark as planned. A step counts as built only when all of them are.
- **Astro builds the pages,** because it gives out plain HTML and adds JavaScript only where a scene is. It can read Markdown from `docs/` directly. Its ready-made theme for documents, Starlight, cannot do that, so the few pages get a simple layout of our own.
- **`site/` has its own list of packages.** Nothing of it is in the program that people install. Both share one lock file as a workspace of pnpm, so one `pnpm install` is enough for all checks.
- **Nothing is published here.** The checks build the site for each proposed change, and keep it as a download.
- **Look.** Light and dark, a look of its own that the dashboard can take over later. The session chooses it in task 1.1 from two drafts, by which one is easier to read on a phone. Colors stand in one place (`site/src/look.ts`), and sizes and shapes in one each (`page.css`, `drawing/objects.ts`), so that the owner can change the look later.

## Risks / Trade-offs

- [The scenes promise more than the program does] → Every step names the requirement that it shows, and a test fails when that requirement is gone.
- [A later change builds something else than a scene shows] → The step still names the requirement of the plan. `add-website` compares each step with the finished program before anything is published.
- [Drawing takes longer than planned] → Only the objects of the main scene are drawn here. The short scenes have their own change.
