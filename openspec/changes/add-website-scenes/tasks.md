## 1. Agree on the look first

- [ ] 1.1 Draw a front page and steps 7 and 8 of the main scene as still pictures, in two looks, light and dark, at phone and desktop size. Take the one whose labels are easier to read at 360 px in light and dark, write the reason into evidence.md, and keep both drafts for the owner
- [ ] 1.2 Write all texts of the four scenes without any drawing, and verify that each step names the requirement that it shows and has no more than three sentences

## 2. The website

- [ ] 2.1 Set up `site/` with checks of its own, also in the workflow for proposed changes, and verify that nothing of it is in the package of the program
- [ ] 2.2 Show the documents from `docs/`, and verify that a broken link and a missing picture stop the build

## 3. The scenes

- [ ] 3.1 Write the format of a scene and the renderer for tiles, blocks, lines and labels, and verify the order from back to front with random scenes
- [ ] 3.2 Draw the objects: person, project, change, question, plan, wall, session, gate, reviewer behind glass, browser, shelf, branch, dashboard, other programs. Verify that each is recognized without its label by somebody who did not draw it, or a second session
- [ ] 3.3 Add movement between two steps and travelers on lines, and verify: forward, back, a jump, a fast double click, a resize in the middle
- [ ] 3.4 Add back, next, the line of steps, replay, pause and keys, and verify each with mouse, touch and keyboard
- [ ] 3.5 Build the main scene with example numbers, and verify that a visitor can tell an example and a planned step from a result
- [ ] 3.6 Build the three short scenes, and verify them the same way
- [ ] 3.7 Draw each step as a still picture when the site is built, and verify the list without JavaScript and with reduced movement
- [ ] 3.8 Compare the requirement of each step with the specs, and verify with one that was renamed and one that is only planned

## 4. For everybody

- [ ] 4.1 Verify keyboard, screen reader, contrast, light and dark, and 360 px with live tests, for the pages and for each scene
- [ ] 4.2 Verify by watching the network that no other server is asked and nothing is stored in the browser except the choice of the theme

## 5. Integration

- [ ] 5.1 Search the finished site for private names and look at each picture, then run all checks and compare the result with every scenario of both specs
