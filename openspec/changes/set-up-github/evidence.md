## Different from the plan

- design.md spoke of what runs when, as if in one workflow. A push and a proposed change have workflows of their own, which share one definition. GitHub looks only at the newest run of each workflow for a required check, so one for both could hide macOS and Windows behind a push that ran on Linux only. design.md now says so.
- design.md said that a rule for the main branch does not work on the free plan. GitHub can also take such a rule for a private repository and not follow it, so the script calls no private repository protected. design.md now says so.
- The search for secrets and private reports are offered only after the owner made the repository public. In a private repository of an organization the search costs money. design.md now says so.
- docs/FACTS.md was right about prices, rules, secrets and pinned steps, but not complete. It now has 12 more facts about GitHub, and 7 about Git, Node and Windows.
- design.md spoke only of a search before each push. What the main branch at the remote shows already is listed, and does not stop a push. The push does not send it, and nobody can take it back. Without this, one name in an old merge would block every later push for good. design.md now says so.
- actionlint, the usual checker for workflows, was not used. The download was refused by the automatic check of this session. The form is checked by GitHub's own parser, in every run of the tests.

## Decisions

- The scripts are TypeScript in `scripts/repository`, because the proposal names `scripts/`, and they are not part of the program. Node starts them without a build. So a push is searched also when nothing was installed or built, and the check on GitHub needs no packages.
- For that, `src/messages` and `src/programs` import with `.ts`, and `run` can give a program something to read.
- Three packages for tests only: GitHub's own parser for workflows, its code for expressions, and `yaml`.
- The list of private names is `.autobuild/private-names.txt`, the same file that the build script uses. Without it the push stops, because nobody could say that no name is in there. An empty file is an answer. It also stops when the list is not saved as UTF-8 or marked UTF-16. Windows PowerShell 5.1 writes other bytes, and which letters they mean depends on the computer. A guess could look for a wrong name and then say that nothing was found.
- A name with up to four letters counts only as a word of its own, also in "TimProject". Otherwise "Tim" would stop at "time". Longer names are found inside of words too, because they stand in domains and folders. The guide says so, and asks for full names.
- "Green Door" in the list also finds green-door, green_door and GreenDoor. A message names the line of the list and the start of an id, and never the private thing, also not in the name of a file or the title of a commit. So it can be pasted somewhere.
- A mail address of who wrote a commit is no finding, because every commit has one. A name from the list is, unless the main branch there shows it already. The script shows all names and addresses before the first push, marks those on the list, and a yes to that commit covers them.
- What is there already is asked from the remote at each push, and not taken from the memory of this copy. The repository can have been deleted and made again.
- On the main branch itself, `pnpm search:private` and the check on GitHub show everything, also what is there already. On a branch, only what is new fails. So a title that somebody typed on the website cannot close the way for all later changes.
- If the search stops at something that is not private, it is added to the lists in `scripts/repository/private-things.ts`. There is no hidden way around, and everybody can see the decision.
- The hook protects the project: the remote `origin`, every other name or address for the same place, and everything on GitHub. Addresses are compared by what they mean. SSH itself says what a name of its own settings stands for, without a connection. It refuses each push to `main` there, and a first push that does not come from the script. The yes to the first push is for one commit, one address, and private or public as the question said. Another remote, such as a copy on a disk, is only searched.
- The search is turned on with `pnpm hook:on`, or as a step of `pnpm github`, and never by installing the packages.
- The script never removes a remote, also not one that it made a second before. By then it can be the one of somebody else.
- While GitHub Actions is off, GitHub says nothing about its other settings. The script asks only about turning it on, and says that the file counts for the rest then.
- Files that are neither UTF-8 nor marked UTF-16 are searched as well as possible, and named as files that a person has to look at.
- If a person has hooks of their own, the search is not turned on. Git runs the hooks of one folder only. The message names the line that keeps both.
- Only the whole word "yes" counts. For a difference, "file" or "github" says which value counts, and only Enter leaves both.
- The script never makes a repository public. It can make one private again, and says before that GitHub deletes its stars then.
- The repository of the remote `origin` counts if there is one on GitHub. Otherwise it is the signed-in account with the name in the file.
- Only merge commits. GitHub writes the mail addresses of all helpers into a commit that it puts together itself, and the search of the history would stop at it forever. It also keeps one commit for each change.
- A proposed change needs no approval by a second person, because there is only one. It needs all four checks, tested with the newest main branch.
- The checks use Node 22.20.0, the oldest one that is supported. Newer ones run on the computers of the developers. pnpm comes with Node, so only three steps by GitHub itself are used. Nothing is cached.
- The tests of `scripts/autobuild` do not run on GitHub. That script only builds the first three changes.
- The tests start fewer programs at the same time on a small computer. Before, 18 tests ran at once everywhere, also on the two cores that GitHub gives a private repository. The limit for one test is 10 minutes now and not 3. No test had reached it, but one came to 118 seconds while other work used 97 percent of this computer. The limit is only there to end a test that hangs.
- A failure keeps its output for 14 days. If something private is in it, it is not kept.
- The form for problems tells where to report harm in words and not with a link. A link there needs the full address, and no account is in this repository.
- Dependabot, discussions and a code of conduct are left out. The design wants no community before there is a program.

## Checked live

GitHub was played by a stand-in for `gh`. Its answers have the form of GitHub's documents and were not recorded from a real account. All pushes went to folders.

- Made a new repository with a yes to every step, and read each line that a person sees. Then changed settings by hand, with an escape code and a line break in a description, and answered "file", "github" and nothing. This showed four things that are repaired: a wrong plural, a rule in one endless line, a promise that nothing costs money, and that "github" for a deleted rule would have broken the file.
- Pushed a branch with a name from the list in a deleted file, pushed to `main`, and pushed again after the steps in CONTRIBUTING.md. The first two were refused with the commit, the file and the next step, and the third arrived.
- Searched this repository: 8 commits and all files in about one second, with the owner's list and without it. Nothing was found in files and messages. Names from the list are in the author of the commits. The script marks them before the first push.
- Followed README.md and CONTRIBUTING.md on a fresh copy in a folder with a space: install, build, scan of a sample project, search without the list, with a list, with an empty one, and with a file that was not committed yet. The advice for that last case was wrong and is repaired.
- Awkward input: a list in UTF-16 from PowerShell, names with &, %, brackets and accents, a folder below the project, two searches at the same time, a repository without a commit, a folder outside of a repository, a wrong option. The last one showed a technical error and is repaired.
- Gave the search 300,000 times the same few letters in one line. One pattern and the counting of lines never came to an end. Both are repaired, and the slowest of 17 such lines takes under one second.
- Ran the step "Run all checks" of the workflow with Git Bash, as GitHub starts it, with a file that was not formatted. It failed, kept its output, and the search stopped at the home folder in it.
- Started `pnpm github` on this computer, where `gh` is missing: one sentence and the next step.
- After the first review: ran the new tests against the reviewed code. They failed at each reported point, and pass now. Then broke the repaired behavior in 24 more ways, and the tests noticed each one.
- Ran the commands of CONTRIBUTING.md from the document itself, in the shell of Git, on Linux and in PowerShell: with a main branch that went on, with a wrong author, and before the first push.
- Read every text of the new cases, with a public repository, hooks of a person, a second remote, and four kinds of findings in one push. Two were not good enough and are repaired: several steps in one long line, and the question about a public repository.
- Looked for more of the same kind as the reported problems. The tag that Git keeps inside of a merge, the name of another repository inside of this one, and a setting of Git that sends a push to another address were not covered either. They are now.
- After the second review: wrote the tests first and saw 31 of them fail, then repaired the code. Broke the repairs and the workflows in 14 ways. The tests missed 3, were sharpened, and notice all of them now.
- Wrote the list with the real Windows PowerShell 5.1, without and with an encoding. The first stops with the next step, and the next step works.
- Two temporary explorers with random data, not part of the repository. One walked the script for GitHub through 24 random states, with 5 starts each. The other made 68 random histories with hidden names, addresses and keys, pushed 204 times, and then read all raw objects of the remote. Neither found a problem in the present code. To see that they can find some, they also ran on older states: the first found the empty values of the second review, and the second a leak in the first build.
- Broke the scripts, workflows and forms in 31 ways in temporary copies. The tests noticed 30. The missing one, a paid search in a private repository, is noticed now.
- Ran the tests of the scripts with Node 22.20.0 too, and all tests on Linux with only two cores, in 130 seconds.
- On Linux, Git passed over the hook in a second working folder, because the file was not marked as executable, and pushed. The mark is now part of the repository.

## Needs the owner

- The scripts were never tried against the real GitHub. With the first real use, so once `gh` is installed and signed in, run `pnpm github` and compare each step with its website before the next yes.
- Before the first push: look at the names and mail addresses that the script shows. Your list of private names has some that stand in the existing commits as their author. If that matters, start with a new history.
- After the first push: see on GitHub that a proposed change runs on Windows, macOS and Linux. macOS was never tried, because no computer here has it.
