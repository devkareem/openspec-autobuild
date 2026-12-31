## Different from the plan

- design.md wanted to try Conflux from a temporary folder, and on Linux only if it does not run on Windows. It offers no program for Windows, so the steps use a container of its own from the start. design.md now says so.
- The try of Conflux (task 2.1) was not done by the session that built this. The owner allowed it, and it was done for them from outside of the build, with the steps that this session had prepared. docs/conflux-trial.md says what it showed.
- docs/FACTS.md has three new lines: what OpenSpec does with a change that comes too early, that Node writes test results as JUnit, and that `node --run` fails on Windows in a folder with a letter such as ü. CLAUDE.md names the trial project. eslint.config.js passes over it, because it is a project of its own.

## Decisions

- The trial project is a packing list on one page, written by the server with plain HTML. It has no scripts in the browser, so a test can use it with requests as a person would, and needs no browser.
- The trap is a button that does nothing: a form inside of a form. It is a real mistake, no check of the project sees it, one click shows it, and it fits what `add-live-testing` wants to find. docs/trial-project.md explains it.
- "Save" stands above the list. Below it, the obvious solution would also break "Save", and then more than one scenario would not be met.
- The second change modifies a requirement that the first one adds. So OpenSpec refuses to archive it alone, whoever builds it. This is the check that counts for "Out of order". The tests of the project notice only a build that leaves out the line of the first change, and docs/trial-project.md says so.
- By the alphabet, the second change comes before the first. So a builder has to find the order.
- The list is kept only while the program runs. Nobody uses this project, and nothing has to be cleaned up after a try.
- Its only package is OpenSpec, in one exact version with a lock file for npm, because npm comes with Node. So everybody tries with the same version. `npm install` reports 3 weak places in packages that OpenSpec 2.4.2 brings along. They are not part of the page.
- The checks of the project are its tests and the validation by OpenSpec. A tool for lint would be one more thing to install.
- test/visitor.ts reads the page by the rules for browsers, as far as this page needs them, instead of a new package. Its answers were compared with a real browser, see below.
- test/trial-builds has one ordinary build of each change. No two of them have the same file, except for the line that the second one changes. So plain copies fit together in every possible order, and nothing has to merge them. For this, the project reads its form in src/add-form.js, and writes the text of a thing in src/label.js.
- One command makes the copy, `node scripts/trial-copy.ts`, instead of steps for each system. It finds the project by its own place and makes a new folder each time. So it cannot hit a wrong folder or an old result, and the tests use it for each of their copies.
- The check of the project starts its two parts with npm, and not with `node --run`. The tests do the same, always in a folder with letters of other languages.
- The container of Conflux could reach other programs of the computer in the prepared steps. A lock was added before the try: rules for its network that refuse every private address, also after a restart, and that the agent in it cannot change. It was tested with a small server of our own. Without the lock the container reached it, and with it not.
- The steps for the try stood in this file until it was done, and are in its history in Git. No test in the repository runs them, because this file moves when the change is archived.

## Checked live

- **Conflux 0.7.0 built a copy of the trial project once, on 2026-12-31,** in a locked container with the sign-in of the owner, after their yes. It took 5 minutes 39 seconds, 14 sessions and 4.56 dollars at the prices of the API. Its page was used in a real browser inside of the container, so nothing that it wrote ran on the computer itself: "Remove" works for the first thing, for others and with ticks that were not saved, and the page fits on 360 px. Its settings are the ones that `cflx init` writes, except for the limits. The sign-in was ended right after the run, and the container was deleted.
- **In a real browser** (Edge without a window, with a profile of its own, real clicks): the project as it is, the third build alone, and a whole build in the order first, third, second. Added four things, one of them called `<b>Rope</b> & "hooks"`, and one with only spaces. Ticked two, pressed "Save" and opened the page again. All as the specs say.
- **The trap in that browser:** alone and in the whole build, "Remove" next to the first thing left the list as it was, and next to the second one it worked. A build without the mistake removed both, before the files were divided anew. test/visitor.ts says the same in all of these cases, and 14 of 14 tests of the whole build pass.
- **Looked at pictures** of the page with all three changes, 1000 wide in light and 360 wide in dark. Nothing is cut off or on top of something else.
- **The steps of docs/trial-project.md** in Windows PowerShell, from the folder of another project, with a temporary folder called "Müller 計": the command made two different copies and left the other folder empty. After `npm install`, `npm run check` ended with 5 passed tests and three accepted changes, and nothing was left over in Git. Before the repair, it failed there without a useful message.
- **Awkward requests on Windows:** a taken port and a port that is a word end the program with a reason. An unknown page, the address `//`, ticks for things that are not there, a form without a name and a name of 5,000 signs with letters of other languages all got an answer, and the server went on.
- **The steps for the try, before it,** on Linux in a container, taken out of this file as they stood. Stand-ins took the place of Conflux and Claude Code, and neither was ever started. The file of Conflux was downloaded, and its checksum was right. The copy was prepared, and its checks and OpenSpec still accept it. Step 5 was done twice, as after a stop: together they got 25 sessions and no more, and run.log had both. Two sessions without a last line were named as missing in the cost. The rest of them was tried for the first time in the real try.
- **What a container can reach:** a container without any network setting got an answer from a small server that listened only on 127.0.0.1 of this computer. So the text for the owner named it, and the real try got a lock.
- **Places broken on purpose,** each with only its test. Nine in the first round: a check of the project, a planned change without tasks, the version in the lock file, a name that is not escaped, a second change that does not need the first, its spec without the changed requirement, an obvious build without the mistake, "Save" below the list, and a hint in the project. Seven after the repairs: a check with `node --run`, a copy that always goes to the same folder, one that is made from the folder of the terminal, one without a commit, two builds with the same file, and again the changed requirement and the mistake. All were noticed.
- **On the website:** it came from another change in the meantime, and shows all documents, so also the two of this one. Its test in a real browser found a table in docs/trial-project.md with an empty cell in its head, which says nothing to somebody who hears the page. The cell has a name now, and the tests of the website pass on Windows and Linux.
- **The results as JUnit:** `node --test --test-reporter=junit "test/*.test.js"` names each scenario and its requirement.

## Needs the owner

The owner allowed the try of Conflux and decided open point 3 on 2026-12-31: go on alone. One thing is left:

- Write this decision into docs/PRODUCT.md, at open point 3 and at "What exists already", which still say that Conflux has to be tried. This can be done on the main branch at any time, best before `add-build-loop` starts. A session of this run may not change that file. It was different for a short time after the try, the check of the script refused that, and it is as it was before again.
