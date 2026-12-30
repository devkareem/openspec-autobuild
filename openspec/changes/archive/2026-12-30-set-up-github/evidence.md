## Different from the plan

- design.md spoke of what runs when, as if in one workflow. A push and a proposed change have workflows of their own, which share one definition. GitHub looks only at the newest run of each workflow for a required check, so one for both could hide macOS and Windows behind a push that ran on Linux only. design.md now says so.
- design.md said that a rule for the main branch does not work on the free plan. GitHub can also take such a rule for a private repository and not follow it, so the script calls no private repository protected. design.md now says so.
- The search for secrets and private reports are offered only after the owner made the repository public. In a private repository of an organization the search costs money. design.md now says so.
- design.md spoke only of a search before each push. What the main branch at the remote shows already is listed, and does not stop a push. The push does not send it, and nobody can take it back. Without this, one name in an old merge would block every later push for good. design.md now says so.
- docs/FACTS.md was right about prices, rules, secrets and pinned steps, but not complete. It now has 12 more facts about GitHub, and 9 about Git, Node and Windows.
- actionlint, the usual checker for workflows, was not used. The download was refused by the automatic check of this session. The form is checked by GitHub's own parser, in every run of the tests.

## Decisions

**What the problems of five reviews had in common.** Two parts decided about the same thing and disagreed. Each repair added a special case, and the next review found the case next to it. So each question got one part that decides, and the others were taken away:

- **Is the search on?** Before, scripts guessed it from the settings of Git and from the text of other hooks. Now `pnpm hook:on` makes one file, and Git itself says where it looks for that. The search is on when exactly this file is there. If another pre-push hook is there, or Git looks somewhere else, it is not on, and nothing is changed. No way is offered to mix two pre-push hooks, because nobody can know what the other one does with the lines and the result. All other hooks of a person keep running. The file has a mark in its first lines, so a later version writes it anew. A push from a branch that is older than the search is refused.
- **What stops a push?** The hook, `pnpm search:private`, the check on GitHub and the first push had rules of their own. Now all ask `judge.ts`. So the search says before a push what the push says.
- **What to do then?** The guide had lists of commands for Git, and their result depended on a state that a person does not see. Now there is one command, `pnpm one-commit`. It works in every state, also again and again and before the first push. It keeps the work of others, and refuses when it cannot be right.
- **What does a text say?** Each kind of private thing had its own idea of how it can be written, and of the signs around it. The code that the fourth review saw missed 2,015 of 6,630 combinations. Now one part takes away every layer in which programs write signs: links, JSON, HTML, Markdown, code and the output of Git. The rules for names, keys, addresses and folders know nothing about that, and look at no sign around them. The tests go through all combinations. After the fifth review this part has its own file, `readings.ts`. It knows mails and tags too, and has the letters of HTML from the official list, so nobody has to think of one that is missing.
- **What is a name?** Rules against false alarms made real names invisible, such as short ones in Japanese. Now a name from the list is found everywhere, also inside of words, with any signs between its words. A finding too much costs a minute. A missed one cannot be taken back. The guide says to write full names.
- **What is a key?** A list of makers was never complete. Now a key is found by a common start, by random signs, or by a word in front of it. How random, was measured with 80,000 made-up values and with real code.
- **Where does a value end?** Each rule had a list of signs that a value can have, and ended at the first other one. So most random passwords were cut to a short piece, and the tests did not show it, because they tried only values with letters and numbers. Now the sign that begins a value also ends it: a quote, a tag, or the `&` of a link. Without one, it goes to the end of the line. The tests go through the whole product of names, 19 ways to write a setting, and random values: 75,449 combinations. The code that the fifth review saw missed 83 of 100, and now it is 1 of 400.
- **What is wrong with Git here?** The scripts looked for one sign, such as one file, and gave advice of their own that often did not help. Now they ask Git for what waits, and show its own words.
- **What does the guide promise?** More than the tests held. Now it names what is found and what is not, and tests check both lists.
- **What does an address mean?** Only Git and SSH are asked for that, and nobody reads the settings directly. Another "origin" stops the script for GitHub before its first question.
- **What do the tests compare?** The workflows are compared word for word and not by a list of what matters.

Other choices:

- The scripts are TypeScript in `scripts/repository`, because the proposal names `scripts/`, and they are not part of the program. Node starts them without a build. So a push is searched also when nothing was installed or built, and the check on GitHub needs no packages.
- For that, `src/messages` and `src/programs` import with `.ts`, and `run` can give a program something to read.
- Three packages for tests only: GitHub's own parser for workflows, its code for expressions, and `yaml`.
- `pnpm one-commit` never puts the list of private names into a commit, also when somebody added it with force. The file stays on the computer.
- The list of private names is `.autobuild/private-names.txt`, the same file that the build script uses. Without it the push stops, because nobody could say that no name is in there. An empty file is an answer. It also stops when the list is not saved as UTF-8 or marked UTF-16. A guess could look for a wrong name and then say that nothing was found.
- No message repeats what was found, also not in the name of a file. So it can be pasted somewhere.
- A mail address of who wrote a commit is no finding, because every commit has one. A name from the list is, unless the main branch there shows it already. The script shows all names and addresses before the first push, marks those on the list, and a yes to that commit covers them.
- What is there already is asked from the remote at each push, and not taken from the memory of this copy. The repository can have been deleted and made again.
- After a push to the main branch itself, GitHub says which commit was there before, and the check fails for what is new since then. In every other case, new is what the main branch does not have. So a title that somebody typed on the website is red once, and does not close the way for later changes.
- The guide names every word behind which a key or a password is found, and a test compares both lists. `pass`, `pw` and `auth` need a sign such as `=` behind them, because they are also words of a sentence and of the output of tests.
- The guide also says how many random keys and passwords are missed. A stricter rule would find them, and would stop at names in ordinary code.
- The marks of a conflict stop `pnpm one-commit` also when they are only an example in a new guide, because nobody else can know that. The message names the files and both ways on.
- When a branch has nothing new, `pnpm one-commit` makes no commit and takes the branch back to where it left the main branch. So old commits with something private go away then too.
- If the search stops at an address or a folder that belongs to nobody, it is added to the lists in `scripts/repository/forms.ts`. There is no hidden way around, and everybody can see the decision.
- The hook protects the project: the remote `origin`, every other name or address for the same place, and everything on GitHub. It refuses each push to `main` there, and a first push that does not come from the script. The yes to the first push is for one commit, one address, and private or public as the question said. Another remote, such as a copy on a disk, is only searched.
- The search is turned on with `pnpm hook:on`, or as a step of `pnpm github`, and never by installing the packages.
- Only the whole word "yes" counts. For a difference, "file" or "github" says which value counts, and only Enter leaves both.
- The script never makes a repository public. It can make one private again, and says before that GitHub deletes its stars then. It never removes a remote, also not one that it made a second before.
- While GitHub Actions is off, GitHub says nothing about its other settings. The script asks only about turning it on, and says that the file counts for the rest then.
- Files that are neither UTF-8 nor marked UTF-16 are searched as well as possible, and named as files that a person has to look at.
- Only merge commits. GitHub writes the mail addresses of all helpers into a commit that it puts together itself, and the search would stop at it. It also keeps one commit for each change.
- A proposed change needs no approval by a second person, because there is only one. It needs all four checks, tested with the newest main branch.
- The checks use Node 22.20.0, the oldest one that is supported. Newer ones run on the computers of the developers. pnpm comes with Node, so only three steps by GitHub itself are used. Nothing is cached.
- The tests of `scripts/autobuild` do not run on GitHub. That script only builds the first three changes.
- The tests start fewer programs at the same time on a small computer, such as the two cores that GitHub gives a private repository. The limit for one test is 10 minutes and not 3. No test had reached it, but one came to 118 seconds while other work used 97 percent of this computer. The limit is only there to end a test that hangs.
- A failure keeps its output for 14 days. If something private is in it, it is not kept.
- The form for problems tells where to report harm in words and not with a link. A link there needs the full address, and no account is in this repository.
- Dependabot, discussions and a code of conduct are left out. The design wants no community before there is a program.

## Checked live

GitHub was played by a stand-in for `gh`. Its answers have the form of GitHub's documents and were not recorded from a real account. All pushes went to folders.

- Made a new repository with a yes to every step, and read each line that a person sees. Then changed settings by hand, and answered "file", "github" and nothing. Did the same with a public repository, a second remote, hooks of a person, and four kinds of findings in one push. What was not good enough is repaired.
- Searched this repository with the owner's list and without it. Nothing was found in files and messages. Names from the list are in the author of the commits. The script marks them before the first push.
- Followed README.md and CONTRIBUTING.md on a fresh copy in a folder with a space.
- Awkward input: a list from the real Windows PowerShell 5.1 with and without an encoding, names with &, %, brackets and accents, a folder below the project, two searches at the same time, a repository without a commit, a folder outside of a repository, a wrong option.
- Ran the general search over 33 MB of code and documents of others, with 5,000 files. It stopped at 257 of them, at checksums, mail addresses, real keys, and home folders of real people. It never took a text for a password that was none.
- After the rules for values were changed, compared them with the ones before on 1,918 real files with 19 MB. Both stop at about 180 places. Only 5 places are new, all in packed code, and none was called a password. Then searched every version of every file in the history of this repository, and corrected the rules until none of its own examples stopped the first push.
- Gave the search 300,000 times the same few letters in one line, for 40 kinds of them. Several patterns never came to an end and are repaired. The tests have such lines now.
- Ran the step "Run all checks" of the workflow with Git Bash, as GitHub starts it, with a file that was not formatted. It failed, kept its output, and the search stopped at the home folder in it.
- Started `pnpm github` on this computer, where `gh` is missing: one sentence and the next step.
- Two tests play random steps against simple rules. One hides a private thing in one of 17 places before a push, and lets Git say what arrived. The other walks the script for GitHub through random states and answers. The seeds are fixed, so that a failure can be repeated. More than 300 other sequences were played as well, the last ones with every private thing in every spelling. One of them found what no review had seen: on a new branch without commits, the search and the push did not say the same.
- Let Node record which lines the tests reach. 14 refusals were never tested, such as every error of GitHub. A table of tests goes through them now.
- After each review, ran the new tests against the reviewed code first. Broke the scripts, the workflows and the forms in more than 80 ways. The tests that did not notice one were sharpened until they did.
- Switched off 135 deciding conditions in nine of the scripts, one after another, and ran the tests each time. 37 were not noticed. Those that nothing needed were taken away, and the others got a test. The rest cannot make a difference, or only on Linux and macOS, where a hook has to be marked as a program. One of the new tests is for a file that was deleted and not committed. The search goes on then, which it did before too.
- After the fifth review, broke 220 more places in the three files that were changed most: every condition, every step that takes a layer away, and every form in a rule. 53 were not noticed. Each got a test with a real example, or was taken away. One was an error that no review had seen: `\u{f6}`, the short way to write a letter in code, was not read. One simpler rule looked right and doubled the number of missed keys, so a test now holds the rates that the guide names.
- Put the name of a person with an accent into a commit, let the real Git write it as a patch, and pushed that file. The search stops at the person and at the long title.
- Ran the tests of the scripts with Node 22.20.0 too, and all tests on Linux with only two cores.

## Needs the owner

- The scripts were never tried against the real GitHub. With the first real use, so once `gh` is installed and signed in, run `pnpm github` and compare each step with its website before the next yes.
- Before the first push: look at the names and mail addresses that the script shows. Your list of private names has some that stand in the existing commits as their author. If that matters, start with a new history.
- After the first push: see on GitHub that a proposed change runs on Windows, macOS and Linux. macOS was never tried, because no computer here has it.
