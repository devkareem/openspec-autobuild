## Different from the plan

- tasks.md 3.2 says "up to four times", and the spec says that a step fails after four early ends in a row. The spec counts: one start and three continues.
- The spec continues a session after every other early end. When the service does not let the run in, such as when nobody is signed in any more, the run pauses and asks the person. Four tries in some minutes could not help, and the step would fail at night for no reason of its own. It goes on with the same session when the run is started again. design.md now says so.
- The proposal names only `src/agent-sessions`. There is also a command `openspec-autobuild builder`, because the spec says what the program shows before a run, and nothing else shows it before `add-build-plan`. design.md, README.md and CLAUDE.md say so.
- design.md names three kinds of events. There is a fourth one for work that has nothing to show, because it ends a wait too. design.md now says so.
- docs/FACTS.md was right about Claude Code but not complete. One fact that was only read is tested now, 12 are new, and 8 are about stopping programs on Windows and about stashes.
- Node ends its programs together with itself on Windows, and PowerShell reports a handled error as a failure. Both are in docs/FACTS.md, because `add-safe-workspace` needs them.

## Decisions

**What the problems of the first review had in common.** Two things:

- **Only the running program knew it.** When it ended in the middle of a session, nobody knew any more how the project was before, which programs belonged to the session, how long it had run, and that a part of the cost was missing. Now all of that is on the disk before it is needed, and is written down again every five to thirty seconds. The next start tidies up first: it stops what is left, puts the project back, and counts the time.
- **Secrets were replaced in many places,** partly after a text had been cut, and also in what the program reads back itself. Now only the run does it, once, before anything else happens to a text. What is read back is never changed.

- A service that is busy or cannot be reached is waited for like a usage limit. Nothing is wrong with the work then.
- A limit neither counts as an early end nor sets the count back. Otherwise a crash and a limit in turn would never end.
- Without a known end of a limit, it tries again after 1, 2, 5, 10, 20 and then every 30 minutes. With one, a minute after it. The 26 hours begin anew only when the session worked in between.
- Before it continues after an early end, it waits 10 seconds, 1 minute and 5 minutes. Claude Code updates itself, and is gone for a moment then.
- A session is silent when it printed nothing for 50 minutes, which is the value of our first build. The person can set another one. The time in which the computer slept does not count.
- When the time limit is reached, the session is stopped, also while it works. Its work stays, and the same session goes on when the person allows more time. Before, a session could go on for hours after the limit. The money is only known when a session ends, so Claude Code is told what is left with `--max-budget-usd`, and stops by itself soon after.
- The time limit counts work and waiting, and not the time in which the run was paused.
- When an agent reports zero or nothing after a crash, the number from before stays. The record says when a part of the cost is unknown.
- One conversation is one entry in the record, with a part for each start and continue. So nothing can be counted twice.
- The record is `sessions.json` for programs and `sessions.txt` for people, with a full log and a file of readable lines for each session. They are written whole and then renamed. If a log cannot be written, the session stops and the person learns why.
- A step has a purpose, such as "build add-greeting". Calling it again with the same purpose goes on where it stopped, also after a pause or a restart of the program.
- Secrets are replaced in everything that is written, shown or given back, and in the prompt. Each sign of a value can be written as it is, as in JSON also inside of JSON, as in a link, or as in HTML. A value with several lines is also found line by line. What is packed, such as in base64, is not found.
- In a structured answer, the words of the schema stay, such as the names of its parts and its fixed values. Otherwise a password like "must" would make the answer useless for the program.
- A password that is an ordinary word, such as "postgres", is replaced everywhere, also in names. That makes texts harder to read, and the run still finds everything again.
- Keys of Claude Code in the terminal are replaced too. For that, the program holds their values in memory, and nowhere else.
- A program belongs to a session only when that is certain. It is ended by its number, and only when the number still has the same start time. On Windows both happen through one open handle, so the number cannot be given to a stranger in between.
- After an interruption, a child of the agent is certain when it was started while our program still held on to the agent. So long, Windows gives its number to nobody else. This is written down every five seconds.
- A run whose program is still there is not touched by a second start. The person learns the number of that program. Whoever has its number and was started before a time at which that program was certainly running is the same one. This is exact, however slow the computer is. Before, the program compared two start times and allowed five seconds between them.
- What a read-only session changed is found with Git: files that are not ignored, branches, tags, all stashes, the checked out branch, what is staged, and the settings and hooks of the repository. Exact bytes are put back, also the ends of lines and the times of stashes. Secrets are taken out of the copies that are set aside, and the names of commits are kept there too.
- Files that Git ignores are only compared and named, and stay as they are. They can hold keys, so no copy is made. Nobody looks into ignored folders, because they can have hundreds of thousands of files. The record names them.
- When the program ended during a read-only session, everything that is different at the next start is put back, also what a person changed in between. It is kept in the folder that is set aside. With the own copy of `add-safe-workspace`, nobody else works there.
- The check before use takes the small model `haiku`, at most 1 dollar, and none of the person's MCP servers. It is one session in two calls, because only a second call shows that a session can be continued.
- When Claude Code does not show that the login of the person pays, the check says that its settings can name another account. This program does not read those settings.
- The oldest Claude Code is 2.1.277, because older ones do not report the cost of a continued session with everything before it. We read that and did not try it.
- `findVersion` and `isOlder` moved from `src/openspec` to `src/programs`, because two capabilities need them.

## Checked live

There were ten tiny real sessions with the owner's sign-in, always with `--model haiku --max-budget-usd 1 --strict-mcp-config` and in new temporary folders. Everything else ran without an account.

- Recorded one real session with three calls: write a file, run a command, give a structured answer. They reported 0.0077, 0.0085 and 0.0163 dollars, each with everything before. I read the cleaned files from start to end, and took out some more details of the account then.
- Let the real Claude Code get ten kinds of errors and a refused connection from a small server on this computer, with a made-up key and an empty settings folder. These recordings are tests now.
- Stopped a real session after 30 seconds, while its command hung with a program of its own. Both programs were gone. The session went on, saw that the first file was there, ran the command again, and finished. In the first try of this, the stop failed halfway. That is repaired and has a test.
- Let a real session wait for a command that hung for five minutes. It was not silent, because Claude Code prints a line every 30 seconds.
- Let the real Claude Code meet a limit, and a server that never answers. After the limit it waited a minute and went on in the same session. In the second case it was stopped as silent, and went on.
- Let a real read-only session run a script of a small project that also wrote a file, changed README.md and printed a value. Both changes were set aside and put back to the byte, and the logs had a placeholder for the value. When a session was told to edit the file directly, Claude Code refused that by itself.
- Ran `builder` with the owner's sign-in in a folder with spaces, &, % and an accent: ready, 0.01 dollars. With an empty settings folder: "Nobody is signed in", with the command for it. With a made-up key and no connection: one sentence and the next step, as JSON.
- Ended the program that follows a real session, while its command ran with a child that goes on by itself. In the first try, both were still there after the next start, because no look at the programs had come in time. Now what the agent started is known without a look. In the second try, the program ended about ten seconds after the command began. The next start stopped both, put a file back that the command had written, and the same session finished.
- Looked at the programs that the real Claude Code starts for one command, in Git Bash and in PowerShell. When only Claude Code is ended, the command goes on.
- Found why a test failed by chance in one of the runs of all checks. The test asked if a program was still running, and compared the start time that Windows names with one that the program had worked out itself. One second was allowed between them. With 60 starts at once, 5 of 60 were further apart. No stranger was ended. The program itself made the same mistake with five seconds when it looks if a run is still going on. There it could have taken a living run for a dead one on a very busy computer. Both ask in an exact way now, and a test with a start that took a minute fails with the code before.
- Then looked for other places that trust the computer to be quick. Replacing a file waits longer for a reader now, and a test no longer measures seconds. For lost output after the end of an agent, a test showed that it cannot happen, so nothing was changed. Ran the tests about programs three times while many programs were started all the time, and all tests of this change four times on Linux.
- Ran the new tests on the code that was reviewed, and they fail there. For stashes, Git settings and ignored files that alone proves little, because the form of the answer changed too. So these and all other new parts were also broken on purpose in copies, in 41 places. The tests noticed 38 at once, and were sharpened for the other three.
- Wrote more than 3,000 random secrets in random ways, up to three around each other. The first version left a piece of a value behind when it ended with a percent sign.
- Broke the code in 36 places in copies, before the first review. The tests noticed 34 at once. One place was not needed any more and is gone. For the other one the test was sharpened. That showed that the name of a session was recorded too late, which is repaired.
- Played 2,000 random lives of a small computer that gives its numbers out again all the time, and compared the family of a session with the truth. No stranger was taken for a child. The first version also accepted a child from the same moment in which its parent was last seen, and that is stricter now.
- Ran the tests of this change six times in a row on Linux. Ran the way for macOS on Linux, with a session of four programs, one of them without its parent.

## Needs the owner

- After the first push: see on GitHub that the tests pass on macOS. Stopping a session uses the command `ps` there, and no computer here has macOS.
