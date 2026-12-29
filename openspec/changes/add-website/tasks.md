## 1. Agree on the look first

- [ ] 1.1 Draw the front page and steps 7 and 8 of the main scene as still pictures, in two looks, light and dark, at phone and desktop size, and have the owner choose
- [ ] 1.2 Write all texts of the four scenes without any drawing, and verify that each step names the requirement that it shows and has no more than three sentences

## 2. The scenes

- [ ] 2.1 Write the format of a scene and the renderer for tiles, blocks, lines and labels, and verify the order from back to front with random scenes
- [ ] 2.2 Draw the objects: person, project, change, question, plan, wall, session, gate, reviewer behind glass, browser, shelf, branch, dashboard, other programs. Verify that each is recognized without its label by somebody who did not draw it, or a second session
- [ ] 2.3 Add movement between two steps and travelers on lines, and verify: forward, back, a jump, a fast double click, a resize in the middle
- [ ] 2.4 Add back, next, the line of steps, replay, pause and keys, and verify each with mouse, touch and keyboard
- [ ] 2.5 Build the main scene, and verify that its counters match the recorded run
- [ ] 2.6 Build the three short scenes, and verify them the same way
- [ ] 2.7 Draw each step as a still picture when the site is built, and verify the list without JavaScript and with reduced movement

## 3. The pages

- [ ] 3.1 Set up `site/` with checks of its own, and verify that nothing of it is in the package of the program
- [ ] 3.2 Build the front page, and verify that every statement about the program has its source in docs/PRODUCT.md, docs/safety.md or docs/trials.md
- [ ] 3.3 Show the documents from `docs/`, and verify that a broken link and a missing picture stop the build
- [ ] 3.4 Take pictures from a real run of the trial project, and verify that pictures of an older version are named by the build

## 4. For everybody

- [ ] 4.1 Verify keyboard, screen reader, contrast, light and dark, and 360 px with live tests, for the pages and for each scene
- [ ] 4.2 Verify by watching the network that no other server is asked and nothing is stored in the browser except the choice of the theme
- [ ] 4.3 Measure the front page on a slow connection with a slowed-down processor, and verify the time in the spec

## 5. Publishing

- [ ] 5.1 Write the workflow that builds, checks and publishes, with pinned steps and the fewest rights, and verify with a failed check that nothing would be published
- [ ] 5.2 Follow every link under an address with a path and under one without, and verify that changing one setting is enough

## 6. Integration

- [ ] 6.1 Search the finished site for private names and look at each picture, then run all checks and compare the result with every scenario of both specs

## Workflow follow-up

- The owner turns on GitHub Pages after the repository is public, or says yes to the script that does it.
- Show the site to three people who do not know the program. After two minutes, each says in their own words what it does, who checks the work, and what it cannot do. What they get wrong is corrected before the release.
