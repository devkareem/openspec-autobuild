# Evidence

## Different from the plan

- design.md said that Astro reads the documents by itself. It does, with a small addition of ours (`site/src/markdown.ts`): links between documents lead to their pages, and on a phone each row of a table becomes a card. design.md now also says that both package lists share one lock file, that each thing has a tile of its own, and that a phone gets a second still picture.
- A counter is called "Repairs" and not "problems repaired" as in the table of design.md. A failed check is repaired too, and by the words of docs/PRODUCT.md only a review finds a "problem".
- In step 1 to 3 and 10 the changes lie in a stack, and everywhere else a change stands as a document. Lying alone, two sessions that saw it for the first time did not recognize it.
- A step names all requirements that its text tells about, and not only one. With one, step 9 would have said "Built" as soon as the branch of a run exists, although it also tells of reviews and pictures. design.md says so now.
- Step 9 does not say any more that the next change starts, as the table in design.md did. Its picture never showed that, and the next step begins with it anyway.

## Decisions

- **Look A, "paper models on a cutting mat", and not look B, "a drawing in blue lines".** At 360 px in light and dark, the labels of look A stand on boxes of their own with a contrast of more than 13 to 1, and no line touches a letter. In look B the letters stand directly on the drawing, and "add-recipes" runs across the wall and the arrow. A second session that saw both without knowing my choice read every label in both, and found look A easier for the same reason. Both are in `drafts/`: the first screen and steps 7 and 8, light and dark, at 360 and 1200 px. To change the look later: `site/src/look.ts`.
- **What a step is about has color, and everything else is plain paper.** This meets "stand out" without hiding the rest of the scene.
- **No switch for light and dark.** No scenario asks for one. The page follows the system, so nothing is stored in the browser, not even a theme.
- **The pictures are hidden from screen readers.** The text of each step says everything that its picture shows, and labels read one by one would be the list of parts that the spec forbids.
- **Astro 7.3.8 and not the newest one.** From 7.4 on, Astro needs Node 22.23.4, and the checks of this repository run with 22.20.0.
- **The tests of the website run in `pnpm check`,** in `test/site`, and so on all three systems. The new job "Website" on GitHub builds it once more and keeps it as a download for 14 days. The rule for the main branch does not wait for this job by name, because what it checks is also in the three checks that the rule waits for. So no setting on GitHub has to change.
- **Linux gets its browser from a package** (`@sparticuz/chromium`, about 77 MB, only for tests), because a plain container has none and nobody may install one there. Windows and macOS use the installed Chrome or Edge. So no test is left out on any system.
- **`package.json` now names `dist` as the only folder of the package.** Before, everything in the repository would have been packed, and with it the website.
- **A document may link to other documents in `docs/` and to full addresses.** A link to another file of the repository stops the build with a message, because the website has only `docs/`.
- **The page `/` has only a short beginning and the section "How it works".** The real front page belongs to `add-website`.
- **The words of the three short scenes are written but not shown,** because they have no pictures before `add-scene-movement`. Their requirements are checked already.
- **The example is a made-up app for recipes with four changes.** `add-website` replaces it with a recorded run.
- **A build that is refused leaves no website behind,** neither the wrong pages nor the ones from before. So the preview can never show old or wrong pages without a word. Building in a second folder and exchanging both would keep the old pages, but Windows refuses to rename a folder while anybody reads a file in it. A new build takes seconds.
- **Pictures and links in a document work in the form of Markdown, and not as HTML.** The message says that, because a file can be there and still not be on the website.
- **The names of files count with their capital letters on every system,** because GitHub looks at them.
- **The website is shown at 127.0.0.1 and not at "localhost".** That name has two addresses, and another program on this computer answered at the other one.
- **Left for the owner to decide, from the reviews:** step 8 says "cannot reach the files", as the scenario of this change does, while its label and docs/PRODUCT.md say "cannot edit". Names of documents and pictures with "#" or "%" do not work. `pnpm site:dev` asks npm for a newer Astro and recommends one that needs a newer Node.

## Checked live

- Built the website with `pnpm site:build` and looked at all ten steps, the documents and the list of documents in Edge, in light and dark, at 360, 800, 1200 and 1280 px. Seen and repaired: labels that covered each other or the back of a thing, an arrow tip under a label, a wall that hid the session, "1 +1" that read like a sum (now "1 was 0"), and a zero that looked like another letter.
- Started `run.ts preview` and got the page of the plan from it. Started `run.ts` without a command: it says which ones there are.
- Built copies with awkward documents: an empty one, one without a heading and with spaces, "&" and "é" in its name, two equal headings, a line of code with 200 letters, a cell with 120 letters and no space, raw HTML. All were built, and nothing scrolled sideways at 360 px. The long line of code needed a mouse to be read, so code wraps now.
- Built copies with a broken link, a broken heading, a link to a file outside of `docs/`, a missing picture, pictures and links as HTML, names in the wrong capital letters, a bare "%", and a renamed requirement. Each build stopped with exit code 1 and one line for each mistake, with the document and the link, or the step and the requirement.
- Built while another program held a page of `site/dist` open: one sentence says so, and the next build works.
- Ran the development server in a folder called "copy (2)", changed a sentence and added a document: both were there within half a second.
- Read the front page with letters of 125, 150 and 200 percent at 360 px: the counters go below each other, and nothing is cut.
- Two sessions that had not drawn anything saw every drawing without labels, one after the other, and a third one saw the last version. The third recognized all things of task 3.2. Before that, the change, the dashboard and the magnifying glass were changed because of what the first two said. Left as it is: a lying sheet alone is hard to recognize, and the site only shows it in a stack. The lamp alone says little, and the site only shows it above the stack.
- Went through all pages in a browser and recorded each request: only the own address, no cookie, nothing stored, no script. Read the page of GitHub about the addresses of visitors again on 2026-12-31: it still says so.
- Searched the finished pages with `scripts/repository/search.ts --folder site/dist`: nothing private. The pictures have only made-up names.
- Broke the code on purpose in ten places, each with its own test: order without height, a planned step shown as built, pictures heard by a screen reader, small letters, no search for headings, no picture on a phone, a file from another server, a closed gate that looks open, a reviewer that sends nothing back, a drawing without origin. Every one was noticed.
- After the first reviews, broke ten more places, each with its own test: things without their marks, no arrows, arrows turned around, no wall, no plain color, no lines for what needs what, caches in `node_modules`, documents that are not watched, one built requirement that is enough, and a check without the address of the website. Every one was noticed. The first review was right that the tests of steps 7 and 8 had read only the data of the scene. They measure the picture on the screen now, in both sections and both themes.
- Built six copies at the same time, twice, with shared packages: no crash, and nothing was written next to the packages.
- The test of the development server failed once in a full run of all tests, and the website was right. The test used the shared `expect` of Vitest, which forgets its test when another one ends first. A small test showed that this order always fails with the shared one and passes with the `expect` of the test itself, which is used now. The browser of the tests also waits longer than its usual 30 seconds now, so that a busy computer is no failure.
- Played 400,000 random scenes for the order from back to front in 20 seconds, without a mistake.
- Ran the tests of the website in the Linux container too, and built the site there with Node 22.20.0. The first run there found that the packaged browser had no fonts, so no text had a height. That was in the test and not in the website, and is repaired.
- Not tried: macOS, and the new job on the real GitHub. The workflow was checked with GitHub's own parser.

## Needs the owner
