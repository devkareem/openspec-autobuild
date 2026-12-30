## Different from the plan

- tasks.md 3.2 says "up to four times", and the spec says that a step fails after four early ends in a row. The spec counts: one start and three continues.
- The spec continues a session after every other early end. When the service does not let the run in, such as when nobody is signed in any more, the run pauses and asks the person. Four tries in some minutes could not help, and the step would fail at night for no reason of its own. It goes on with the same session when the run is started again. design.md now says so.
- The proposal names only `src/agent-sessions`. There is also a command `openspec-autobuild builder`, because the spec says what the program shows before a run, and nothing else shows it before `add-build-plan`. design.md, README.md and CLAUDE.md say so.
- design.md names three kinds of events. There is a fourth one for work that has nothing to show, because it ends a wait too. design.md now says so.
- docs/FACTS.md was right about Claude Code but not complete. One fact that was only read is tested now, 11 are new, and 5 are about stopping programs on Windows.
- Node ends its programs together with itself on Windows, and PowerShell reports a handled error as a failure. Both are in docs/FACTS.md, because `add-safe-workspace` needs them.

## Decisions

- A service that is busy or cannot be reached is waited for like a usage limit. Nothing is wrong with the work then.
- A limit neither counts as an early end nor sets the count back. Otherwise a crash and a limit in turn would never end.
- Without a known end of a limit, it tries again after 1, 2, 5, 10, 20 and then every 30 minutes. With one, a minute after it. The 26 hours begin anew only when the session worked in between.
- Before it continues after an early end, it waits 10 seconds, 1 minute and 5 minutes. Claude Code updates itself, and is gone for a moment then.
- A session is silent when it printed nothing for 50 minutes, which is the value of our first build. The person can set another one. The time in which the computer slept does not count.
- The limits on time and money are looked at before each start and while it waits. A session that is running may finish. Claude Code is told what is left of the money with `--max-budget-usd`, so it stops by itself soon after.
- The time limit counts work and waiting, and not the time in which the run was paused.
- When an agent reports zero or nothing after a crash, the number from before stays. The record says when a part of the cost is unknown.
- One conversation is one entry in the record, with a part for each start and continue. So nothing can be counted twice.
- The record is `sessions.json` for programs and `sessions.txt` for people, with a full log and a file of readable lines for each session. They are written whole and then renamed. If a log cannot be written, the session stops and the person learns why.
- A step has a purpose, such as "build add-greeting". Calling it again with the same purpose goes on where it stopped, also after a pause or a restart of the program.
- Secrets are replaced in everything that is written, shown or given back, and in the prompt. They are found as they are, in JSON, in JSON inside of JSON, in links, and line by line when they have several lines. Keys of Claude Code in the terminal are replaced too. For that, the program holds their values in memory, and nowhere else.
- A program belongs to a session only when that is certain. It is ended by its number, and only when the number still has the same start time. On Windows both happen through one open handle, so the number cannot be given to a stranger in between.
- Secrets are also taken out of the files that are set aside.
- What a read-only session changed is found with Git: files that are not ignored, branches, tags, stashes, the checked out branch and what is staged. Exact bytes are put back, also the ends of lines. Changes in ignored files are not noticed, because tests write there all the time.
- The check before use takes the small model `haiku`, at most 1 dollar, and none of the person's MCP servers. It is one session in two calls, because only a second call shows that a session can be continued.
- The oldest Claude Code is 2.1.277, because older ones do not report the cost of a continued session with everything before it. We read that and did not try it.
- `findVersion` and `isOlder` moved from `src/openspec` to `src/programs`, because two capabilities need them.

## Checked live

There were seven tiny real sessions with the owner's sign-in, always with `--model haiku --max-budget-usd 1 --strict-mcp-config` and in new temporary folders. Everything else ran without an account.

- Recorded one real session with three calls: write a file, run a command, give a structured answer. They reported 0.0077, 0.0085 and 0.0163 dollars, each with everything before. I read the cleaned files from start to end, and took out some more details of the account then.
- Let the real Claude Code get ten kinds of errors and a refused connection from a small server on this computer, with a made-up key and an empty settings folder. These recordings are tests now.
- Stopped a real session after 30 seconds, while its command hung with a program of its own. Both programs were gone. The session went on, saw that the first file was there, ran the command again, and finished. In the first try of this, the stop failed halfway. That is repaired and has a test.
- Let a real session wait for a command that hung for five minutes. It was not silent, because Claude Code prints a line every 30 seconds.
- Let the real Claude Code meet a limit, and a server that never answers. After the limit it waited a minute and went on in the same session. In the second case it was stopped as silent, and went on.
- Let a real read-only session run a script of a small project that also wrote a file, changed README.md and printed a value. Both changes were set aside and put back to the byte, and the logs had a placeholder for the value. When a session was told to edit the file directly, Claude Code refused that by itself.
- Ran `builder` with the owner's sign-in in a folder with spaces, &, % and an accent: ready, 0.01 dollars. With an empty settings folder: "Nobody is signed in", with the command for it. With a made-up key and no connection: one sentence and the next step, as JSON.
- Broke the code in 36 places in copies. The tests noticed 34 at once. One place was not needed any more and is gone. For the other one the test was sharpened. That showed that the name of a session was recorded too late, which is repaired.
- Played 2,000 random lives of a small computer that gives its numbers out again all the time, and compared the family of a session with the truth. No stranger was taken for a child. The first version also accepted a child from the same moment in which its parent was last seen, and that is stricter now.
- Ran the tests of this change six times in a row on Linux. Ran the way for macOS on Linux, with a session of four programs, one of them without its parent.

## Needs the owner

- After the first push: see on GitHub that the tests pass on macOS. Stopping a session uses the command `ps` there, and no computer here has macOS.
