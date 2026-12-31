# Evidence

## Different from the plan

- design.md said that the renderer moves things and knows both states from the data of the scene. A small program in the page does it (`site/src/scenes/play.ts`), and it reads both places from the two still pictures. So the data is not sent a second time, and there cannot be two truths. design.md says so now.
- A fourth object was drawn besides shelf, clock and other programs: a globe for the internet. Without it, nobody sees where the push wants to go.
- The floor of the main scene is now shown in the same section at every step. Before, some steps showed a little more at the top, and the whole floor would have jumped between two steps. The still pictures of a wide screen are up to 70 units higher because of that.

## Decisions

- **The scene on the page is the still picture itself.** A chosen step shows its picture at once, and then its things come from where they were. A click, a jump or a double click in the middle ends the movement and leaves the next still picture. There is no second drawing that could differ.
- **Steps that are not shown are only cut away on the screen.** A browser does not say if somebody uses a screen reader. So a screen reader always has the whole list of steps, the same as without JavaScript, and no list of drawn parts. Who uses the buttons with it hears title, text and what changed of the chosen step.
- **Less movement means the list of all still pictures,** as design.md says, without buttons. The page follows the setting while it is open, and comes back to the step where it was.
- **Replay ends a pause,** because whoever asks to see it again wants to see it move. Choosing a step does not end it.
- **Things move for one second, and words and arrows come after them.** Together that is 1.35 seconds. Then only the signs on the arrows go on, and in the wait the hand of the clock.
- **Keys are arrows, R and P, and work only inside of a scene,** after a click or with Tab. Together with Ctrl, Alt, Shift or Cmd they belong to the browser. The line below the buttons names them, except on a phone.
- **"Back" at the first step and "next" at the last one look pale but can still be reached.** Otherwise somebody who uses keys would lose their place on the page there.
- **All steps of a scene share a place that is as high as the highest one.** So the buttons and the rest of the page never jump. The price is some empty room below short texts on a phone.
- **A phone shows another part of the floor at each step, at once and without a ride of the camera.** Only the things of a step move, as design.md wants it.
- **The three short scenes are on the same page, below the main one,** with links to them above it. `add-website` can move them.
- **The scene about a stuck change has its own example:** two changes are finished, the third is stuck, the fourth needs it, and the fifth does not. In the plan of the main scene, everything after the second one would have to wait, and nothing could go on.
- **Short scenes have no counters,** because their words have no numbers. Each picture says "A made-up example, not a result".

## Checked live

- Built the website with `pnpm site:build` and looked at all 21 steps in Chrome, light and dark, at 360 and 1280 px, and at the frames of 14 movements at four or five moments each. Seen and repaired: labels that covered an arrow or each other, five phone pictures that were too small, ten steps that did not fit next to each other on a phone and at 800 px, and a clock that still turned after the wait was over.
- A second session that had not drawn anything saw the new things and all short scenes without labels. It recognized shelf, clock, containers and globe. Changed because of what it said: a container that went down was only a black block, the work on the shelf had lost its red sign, the arrow to the shelf began at an empty place, the clock showed the same time before and after the wait, the waiting session was plain, and two cards in the last step looked like doors. That step now has a list with your mark. Left as it is: the wall is low, as in the main scene, and without its label "limit reached" could also be a crash.
- Clicked, tapped and typed through all scenes: back, next, every step, replay, pause and go on. Double and triple clicks, a jump in the middle of a movement, a window that got smaller from 1280 to 360 px in the middle, letters of 200 percent on 360 px, the setting for less movement turned on and off in the middle of a movement and during a pause, and a printed page.
- Scrolled over a scene with the wheel and with a finger, from its beginning to its end. First the finger did not scroll at all. The same happened on a page without a scene, so it was the tool and not the scene, see docs/FACTS.md. With real touch events it scrolls.
- Went through all scenes and recorded each request: nothing is asked after the page is there, and nothing comes from another server. No cookie, nothing stored.
- Measured in Chrome: a click takes 2 to 5 milliseconds in the page, and up to 12 with the new picture.
- Broke the code on purpose in ten places, each with its own test: things that are not put back, a pause that holds nothing, a paused scene that moves, a scene that holds the finger, one that holds the wheel, a step that comes by itself, work that is not on the shelf, a program that does not go down, movement for those who want less, and steps that a screen reader cannot hear. Every one was noticed.
- Played 900 random lives of somebody who clicks around, with keys, pauses, other sizes and the setting for less movement in between: no mistake. After each click the right step was shown, and in the end every picture was the still picture, to the last sign. This took 8 minutes on a busy computer. In the usual tests there are 20 lives, which take some seconds.
- Ran the tests of the scenes in the Linux container too: all 128 passed.
- Used the development server with the scenes: they move there too, without a mistake in the browser.
- Searched the finished pages with `scripts/repository/search.ts --folder site/dist`: nothing private. The pictures have only made-up names.
- Not tried: Firefox and Safari, macOS, a real phone, and a person with a real screen reader. The tests read what the browser gives to a screen reader, and send touches to Chrome that shows itself as a phone.

## Needs the owner
