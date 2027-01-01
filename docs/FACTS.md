# Facts we build on

Checked on 2026-12-26, unless a line names another date. "Tested" means that we ran it on Windows. "Read" means that we read the page. Pages were read by a tool, partly as a summary, so read the original again before you rely on the wording.

## OpenSpec 2.4.2

| Fact | How we know |
|---|---|
| `openspec init` offers 87 agents | Tested, counted in its help |
| `openspec list --json`, `status --change <name> --json` and `instructions apply --change <name> --json` give everything a scan needs | Tested |
| A change has no field for "needs another change". Known fields are schema, preset, created, goal, affected_areas, initiative, skip_specs and retire_capabilities | Read in its code |
| `list --json`, `status --all --json` and `validate --changes --strict --json` answer for all changes at once, and have the same form in 2.0.0, 2.4.2 and 2.5.0. 1.8.0 does not know `status --all` | Tested on 2026-12-29 |
| `validate` calls a change valid whose `.openspec.yaml` is broken or names an unknown schema. Only `status` shows that error. So a scan needs both | Tested on 2026-12-29 with 2.0.0 and 2.5.0 |
| `list` also shows folders that begin with a dot. `status` and `validate` pass over them | Same test |
| `status` and `validate` end with exit code 1 when any change has an error, and still give the complete JSON | Same test |
| A change that modifies a requirement which is not in the specs yet, because another planned change adds it: `validate --strict` accepts it and only adds a note. `archive` refuses it with exit code 1, names the requirement and changes nothing | Tested on 2026-12-31 |
| Without a folder `openspec`, it can take the changes of a "store" elsewhere on the computer. `root.source` in the answer says so | Tested on 2026-12-29 with a store in a temporary folder |
| `show <change> --type change --json --deltas-only` names each requirement of a change with ADDED, MODIFIED, REMOVED or RENAMED, and has the same form in 2.0.0 and 2.4.2. It answers for one change at a time, and only when its `proposal.md` has the sections `Why` and `What Changes`. `list`, `status` and `validate` do not ask for that. So a change can be ready and `show` still refuses it | Tested on 2026-12-31 with all 20 changes of this repository, with one that has all four, and with proposals that are missing or have other sections |
| `validate --strict` calls a change valid that modifies a requirement which only another unfinished change adds. It says only as `INFO` that archiving would refuse it | Tested on 2026-12-31 with 2.0.0 and 2.4.2 |
| It sends anonymous numbers about its use, unless `OPENSPEC_TELEMETRY=0` is set. With `--json` it sends nothing before a person has seen the notice about it | Read in its code |
| Skills go to a folder that belongs to each agent, or to the shared `.agents/skills`. Claude Code, Codex, Cursor, Gemini CLI and GitHub Copilot together needed two folders | Tested |
| `openspec update --force` keeps an extra skill next to its own, and an extra file `openspec/autobuild.yaml` | Tested |
| Skills can also be installed for the whole computer (`--scope global`) | Read in its help |
| No official way for others to add a command or skill. Presets carry a schema, rules and lifecycle actions | Read: https://openspec.dev/docs/presets |
| Lifecycle actions are instructions for the agent and do not run a program | Read: https://openspec.dev/docs/lifecycle-actions |
| The community list wants a public repository, an open-source license and documents. Apply with an issue | Read: https://openspec.dev/docs/community |

## Claude Code

| Fact | How we know |
|---|---|
| `claude -p` runs without a person. `--output-format stream-json --verbose` shows the progress, `--resume <id>` continues, `--json-schema` gives a structured answer | Tested |
| `--permission-mode auto --permission-prompts none` works for hours without a person, and refuses what is not allowed | Tested |
| `total_cost_usd` and `modelUsage` in the last event of a continued session include everything before it. `usage` has only the last part. So the cost of a run is the last number of each session, added up | Tested on 2026-12-29 with version 2.1.358, in the logs of 8 finished changes, and again on 2026-12-30 with a session that was continued twice (test/recordings) |
| This is so since version 2.1.277. Before, each continue began at zero. The total is saved only when Claude Code ends normally, so the part of a session that was stopped is missing in it. After a crash, the numbers can be zero | Read on 2026-12-30: https://code.claude.com/docs/en/agent-sdk/cost-tracking |
| A `PreToolUse` hook gets each command before it runs, and refuses it with exit code 2. The session reads the reason and goes on in another way | Tested on 2026-12-27, for `timeout` and `kill` in Git Bash |
| After an error of its service, the last event says `is_error: true` and still has the subtype `success`. Look at `is_error` | Tested on 2026-12-30 with ten kinds of errors and a refused connection. The real Claude Code 2.1.358 got them from a small server on the same computer, with a made-up key |
| It names the kind of an error in the field `error` of the last `assistant` message, such as `rate_limit`, `server_error`, `billing_error` or `authentication_failed`. A usage limit and a used-up budget both are `rate_limit`, and only the text tells them apart. A refused connection is `server_error` | Same test, and read: https://code.claude.com/docs/en/errors |
| `rate_limit_event` also comes when all is well. Only `status: rejected` is a limit, and `resetsAt` is its end in seconds | Seen on 2026-12-30 when all was well. Read for a limit: https://code.claude.com/docs/en/agent-sdk/typescript |
| When nobody is signed in, the answer is an ordinary result with "Not logged in", and the exit code is 1. The command for signing in is `claude auth login` | Tested on 2026-12-30 with an empty `CLAUDE_CONFIG_DIR` |
| When `--resume` does not find the session, the result has `startup_failure_reason: resume_target_not_found` | Tested on 2026-12-30 |
| `--max-budget-usd` counts only what this call costs, and not what a continued session had cost before. So it gets what is left of a limit | Tested on 2026-12-30 with version 2.1.358: a session that was continued eight times, a small server on the same computer and a made-up key |
| When the service does not run the safety check of auto mode, a command is refused, also with `--allowedTools Bash`. A rule that names exactly this command lets it through | Tested in the same way |
| A session whose first request failed can be continued, and still knows its task | Tested on 2026-12-30 with the same small server |
| With `-p`, it waits three seconds for the first byte of the task on its standard input, and then goes on without a task. When the first byte is there, it waits for the rest, also 20 seconds | Tested on 2026-12-30 with version 2.1.358, a small server on the same computer and a made-up key |
| While a command runs, a `tool_progress` event comes every 30 seconds. So a command that hangs is not silence. Claude Code itself moves it to the background after its time limit | Tested on 2026-12-30 |
| With `-p`, a key in `ANTHROPIC_AUTH_TOKEN` or `ANTHROPIC_API_KEY` is used before the person's sign-in, in this order and without a question. `apiKeySource` in the first event names a key that is used. It is `none` for a login, and also for a token and a cloud account | Read: https://code.claude.com/docs/en/authentication and https://code.claude.com/docs/en/agent-sdk/typescript. Tested on 2026-12-30 for a login and a key |
| Six variables let a cloud account pay before everything else: `CLAUDE_CODE_USE_` with `BEDROCK`, `VERTEX`, `FOUNDRY`, `MANTLE`, `ANTHROPIC_AWS` or `ANTHROPIC_GOOGLE_CLOUD`. `ANTHROPIC_PROFILE` comes after a key and before a login. Only for a login, the last event has `credential_expires_at` | Read on 2026-12-30: https://code.claude.com/docs/en/env-vars, and the two pages above. The last sentence tested for a login. The recordings in test/recordings have a made-up day there |
| `--permission-prompts` needs version 2.1.259. Auto mode needs Opus 4.6, Sonnet 4.6, Haiku 5.5 or a newer model. Without it, a session starts in another mode and says so in `permissionMode` of the first event | Read on 2026-12-30: https://code.claude.com/docs/en/permission-modes |
| With `CLAUDE_CODE_RETRY_WATCHDOG=1` it waits for limits by itself. `api_retry` events show that, and `retry_delay_ms` says how long it waits until the next try | Read on 2026-12-30: https://code.claude.com/docs/en/errors. The events tested |
| It gives variables such as `CLAUDECODE`, `CLAUDE_CODE_SESSION_ID` and `AI_AGENT` to each program that it starts | Seen on 2026-12-30, and read: https://code.claude.com/docs/en/env-vars |
| The sandbox works on macOS, Linux and WSL2, not on Windows itself. The page says that it is not a security boundary, and that commands can still read most files | Read: https://code.claude.com/docs/en/sandboxing |
| In a dev container, a run can work without permission questions. The login inside the container can still be read by the project | Read: https://code.claude.com/docs/en/devcontainer |
| Others may not offer Claude.ai login in their own product, or collect or pass on such logins. The page also says that this does not stop a person from signing in to the unmodified Claude Code with their own subscription. It does not mention tools that start it by script | Read: https://code.claude.com/docs/en/legal-and-compliance |
| "Claude Code" and "Anthropic" may not be part of a product name | Same page |

## Codex

| Fact | How we know |
|---|---|
| `codex exec` runs without a person. `--json` shows the progress, `codex exec resume <id>` continues, and `--output-schema <file>` gives a structured answer. The task can come from the standard input, with `-` in its place | Tested on 2026-12-31 with version 0.180.0 and a ChatGPT plan, also continued (test/recordings/codex). Read: https://learn.chatgpt.com/docs/non-interactive-mode |
| `--sandbox`, `--cd` and `--approvals-reviewer` count for a continued session when they come before `resume`. Without `--cd`, it goes on in the folder that it began in, wherever it is started. A path that is not a full one is looked for from the folder that Codex is started in | Tested on 2026-12-31. `--cd` with a small server on the same computer and a made-up key, and the last sentence with nobody signed in |
| It starts read-only. Other modes are `workspace-write` and `danger-full-access`. What the mode does not allow needs a decision. Without other options, `exec` leaves that to a person who is not there, says so in a warning, and refuses | Tested on 2026-12-31. Read: https://learn.chatgpt.com/docs/sandboxing |
| With `--approvals-reviewer auto-review`, another model of OpenAI decides instead. The option is new in 0.180.0, and 0.179.0 does not have it. `--approve-for-me` does the same, but not together with `--sandbox` | Tested on 2026-12-31 with both versions. Read: https://learn.chatgpt.com/docs/sandboxing/auto-review |
| It has three sandboxes on Windows itself, but uses none unless its settings name one. Then `workspace-write` is the same as `read-only`, and each command and each edit needs a decision, which takes about five seconds. With `approval_policy=never`, every command is refused, also one that only reads, and the session still ends as if all was well | Tested on 2026-12-31 on Windows 11 without any settings. `add-safe-workspace` and `add-codex-builder` need this |
| The new sandbox `mxc` works with `--enable prefer_mxc` on Windows 11 with build 26300: a read-only session cannot write, and one with `workspace-write` can write into the project and the temporary folder, and not into `.git` or the network. Codex still calls the setting unfinished. The older one, `unelevated`, hung for more than two minutes in a temporary folder until it was stopped | Tested on 2026-12-31. Read: https://learn.chatgpt.com/docs/windows/windows-sandbox |
| A session with `--sandbox read-only` and `auto-review` wrote a file through a command when its task said so. When the task said that it may not change files, it did not try | Tested on 2026-12-31 on Windows without a sandbox |
| It never says what a session cost. `turn.completed` has only the number of words (tokens), with everything before a continue | Tested on 2026-12-31 with a ChatGPT plan and with a made-up key |
| Why a session ended early is only a text in `turn.failed`, without a kind or a number. Such as "You’ve hit your usage limit", "Your workspace is out of credits" or "Quota exceeded". All of these texts are in one file of its code | Tested on 2026-12-31 with 17 kinds of errors from a small server on the same computer and a made-up key. Read in its code: codex-rs/protocol/src/error.rs |
| The end of a usage limit is in that text too, in the time of the computer and to the minute: "try again at 3:05 PM" for today, and "Jan 5th, 2027 3:05 PM" for another day | Same test |
| What it says before a session begins comes only as an error in words and not as JSON, such as that nobody is signed in or that a session is unknown ("no rollout found for thread id"). The command for signing in is `codex login` | Tested on 2026-12-31 with an empty `CODEX_HOME` |
| After most errors it tries again five times by itself, within about 30 seconds. Each time there is an `error` event with "Reconnecting... 1/5", which is no end. Without a connection, it goes on trying without an end | Tested on 2026-12-31. Without a connection for two minutes, until it was stopped |
| It sends an `error` event for each error, also for one that passes, and does not say which of the two it is. Only `turn.completed` or `turn.failed` says how the turn ended. A turn that was interrupted gets neither | Read on 2026-12-31 in the code of 0.180.0: codex-rs/exec/src/event_processor_with_jsonl_output.rs |
| An `item.completed` of the type `error` with `severity: warning` is only a warning | Tested on 2026-12-31 |
| It says nothing while a command runs. So a long command looks like silence | Tested on 2026-12-31 with a command of 50 seconds |
| The service takes only schemas in which each object has `additionalProperties: false` and names all of its parts as `required`. The name of a part may not have a quote in it | Tested on 2026-12-31, apart from `required`. Read for that: https://developers.openai.com/api/docs/guides/structured-outputs |
| `codex exec` takes a key in `CODEX_API_KEY` before the person's sign-in. It does not use one in `OPENAI_API_KEY` | Tested on 2026-12-31 with made-up keys and a small server. Read: https://learn.chatgpt.com/docs/config-file/environment-variables |
| `codex login status` says how somebody is signed in, as an error output: "Logged in using ChatGPT", or "API key configured" with a part of the key. It does not look at `CODEX_API_KEY` | Tested on 2026-12-31. The last sentence read in its code |
| It gives variables such as `CODEX_THREAD_ID`, `CODEX_SESSION_ID`, `CODEX_CI` and `AI_AGENT` to each program that it starts | Seen on 2026-12-31 |
| It gets its list of plugins with Git in the background, and can leave these programs behind when it ends. A run stops them and names them in the record | Seen on 2026-12-31 with an empty `CODEX_HOME` |
| For programs that start Codex, OpenAI recommends an API key: "Use API key authentication for programmatic Codex CLI workflows, such as CI/CD jobs". For public repositories, it advises against bringing a ChatGPT login to a test computer, because its file works like a password. It says nothing against a ChatGPT plan on a person's own computer | Read on 2026-12-31: https://learn.chatgpt.com/docs/auth and https://learn.chatgpt.com/docs/auth/ci-cd-auth |

## Git Bash on Windows

| Fact | How we know |
|---|---|
| `kill` and `timeout` can end programs that do not belong to them. Docker Desktop went down twice in the second in which one of them acted, and its programs ended with the code that these commands use | Seen on 2026-12-26 and 2026-12-27 |
| It looks for child programs by the number of the parent and does not compare which of them is older. Windows gives numbers out again, so a stranger can look like a child | Read in its code: https://github.com/git-for-windows/msys2-runtime/blob/main/winsup/cygwin/include/cygwin/exit_process.h |
| That this is the reason for what we saw is likely and not proven. More than 41,000 tries with small programs did not repeat it | Tested on 2026-12-27 |

## Git and Node

Tested on 2026-12-29 with Git 2.47.0 on Windows and in a Linux container.

| Fact | How we know |
|---|---|
| Git on Linux passes over a hook that is not marked as executable, prints only a hint, and pushes all the same. On Windows the mark has no meaning, and is set with `git add --chmod=+x` | Tested |
| After the merge of a signed tag, the head of the commit holds the whole tag, with its text and who made it. `git log` does not show it | Read: https://git-scm.com/docs/gitformat-signature |
| `ssh -G <name>` prints which computer a name from the settings of SSH stands for, and connects to nobody | Tested with OpenSSH 9.9 |
| `Set-Content` of Windows PowerShell 5.1 writes one byte for each letter unless `-Encoding utf8` is given. So a name with an accent is not UTF-8 | Tested |
| `core.hooksPath` replaces the hooks in `.git/hooks`. Git runs those of one folder only, and says nothing about the others. With an empty value it looks at the top of the drive. `git rev-parse --git-path hooks` says where it really looks | Tested |
| `git clone --no-local` of a folder takes only what the last commit leads to. `--no-hardlinks` alone copies every file of the repository, also stashes and commits that no branch has any more. The log of a new branch in a clone names the folder of the original, unless `core.logAllRefUpdates=false` is set for the clone | Tested on 2026-12-31 with Git 2.47 |
| `git fetch <folder> <branch>:<branch>` refuses a branch that somebody has checked out, also in a worktree, and also when there is nothing new. It refuses one with other commits too. `--no-write-fetch-head` and `--no-tags` keep it from changing anything else | Tested on 2026-12-31 with Git 2.47 |
| `git fetch` from a folder brings commits that name files of Git LFS, and not what is in these files. A checkout fails then ("smudge filter lfs failed"). The contents are files in `.git/lfs/objects`, each with its fingerprint as its name. Copying them into the other repository is enough | Tested on 2026-12-31 with Git LFS 3.5.1 on Windows |
| `git status` and `git log --all` say nothing about commits that were made in a submodule once the outer repository has noted them. Its commits are in `.git/modules`. `git log --all` does know the commits of other worktrees, and `git status` not their files | Tested on 2026-12-31 with Git 2.47 |
| A clone of a partial clone fails with "git-pack-objects died with error", because old contents are missing. With `--depth=1` it works, and new commits can be fetched back from it | Tested on 2026-12-31 with Git 2.47 |
| `git fetch <folder> <id>:refs/heads/<name>` gets every commit by its id, also one that nothing names. It works the same for a stash, and for a repository that is in another one | Tested on 2026-12-31 with Git 2.47 on Windows and 2.39 on Linux |
| In a project with submodules, `git fetch` and `git pull` also look for the commits that a new state of a submodule names, where the submodule came from. When nobody has them there, they end with an error. `--no-recurse-submodules` prevents it | Tested on 2026-12-31 with Git 2.47 |
| When a folder in a project is a repository of its own, `git add` stores only a link to its commit, and prints a hint. Afterward, `git status` is silent, and nobody who gets the commit has what is in the folder | Tested on 2026-12-31 with Git 2.47 |
| In the folder of a repository itself, `refs/stash` is a name and a file. Git refuses to choose, unless there is a `--` behind it | Tested on 2026-12-31 with Git 2.47 |
| `git status` says nothing about files in the folder of a submodule that was never fetched, and `git add -A` does not take them either | Tested on 2026-12-31 with Git 2.47 on Windows and 2.39 on Linux |
| With `--autostash`, a stopped `git rebase` keeps the open changes as a commit that only the file `.git/rebase-merge/autostash` names, and a stopped `git merge` only `MERGE_AUTOSTASH`. `git status` and `git log --all` do not know it. With `reftable`, the second one is no file, and `git rev-list MERGE_AUTOSTASH` finds it | Tested on 2026-12-31 with Git 2.47 on Windows, and with files also with 2.39 on Linux |
| `git fetch` from a clone that has only its newest commits brings no branch, prints only a warning and ends with code 0. It leaves the new commits without their parents, and a later `git rev-list` from them fails. After `git fetch --unshallow` in that clone it works. Its file `shallow` names the oldest commits that it has | Tested on 2026-12-31 with Git 2.47 on Windows and 2.39 on Linux |
| After finished work, and without special settings, the folder `.git` has only these names: `HEAD`, `config`, `description`, `hooks`, `index`, `info`, `logs`, `objects`, `refs`, `packed-refs`, `branches` (Git 2.39), `shallow` in a clone with only its newest commits, `lfs` with Git LFS, and the notes `COMMIT_EDITMSG`, `ORIG_HEAD`, `AUTO_MERGE` and `REBASE_HEAD`, of which the last one stays after a rebase with a conflict. Everything that is in progress has another name there, such as `rebase-merge`, `MERGE_HEAD`, `MERGE_AUTOSTASH` or `BISECT_LOG`, and so have `worktrees` and `modules`. `git fetch` leaves `FETCH_HEAD`, also when it failed because there is no `origin`. Three settings add names to every repository: `rerere.enabled` makes `MERGE_RR` and `rr-cache` with the first commit, `core.splitIndex` makes `sharedindex.<id>`, and `core.fsmonitor` makes `fsmonitor--daemon`. `git clone --config <name>=false` turns them off for one clone, also when the person has them for all | Tested on 2027-01-01 with Git 2.47 on Windows and 2.39 on Linux: commits, merges, rebases and cherry-picks with conflicts, stashes, `gc` and `maintenance`. The three settings on Windows, and what turns them off on both |
| With `init.defaultRefFormat=reftable`, a new clone keeps its names in `.git/reftable`, and much of what is in progress is no file any more. `git -c init.defaultRefFormat=files clone` comes before the settings of the person, and older versions of Git ignore it | Tested on 2027-01-01 with Git 2.47 on Windows and 2.39 on Linux |
| `git rev-list --all` lists only commits, and says nothing about a name that leads to a file or a folder, such as `git tag <name> <id of a file>`. `git for-each-ref` shows what each name leads to. `git clone` brings such a tag when its file is in the history that it takes | Tested on 2027-01-01 with Git 2.47 on Windows and 2.39 on Linux |
| `git rev-list --all` fails ("bad object") when the file of a branch is empty or names a commit that is not there. `git for-each-ref` only prints a warning about an empty one | Tested on 2027-01-01 with Git 2.47 on Windows, and an empty one also with 2.39 on Linux |
| `git log --format=…` also prints lines about signatures when `log.showSignature` is set. `git rev-list` does not | Tested on 2026-12-31 with Git 2.47 on Windows and 2.39 on Linux |
| `git fetch <folder> <id>:<branch>` also brings each tag that leads to one of these commits, unless `--no-tags` is given | Tested on 2026-12-31 with Git 2.47 on Windows and 2.39 on Linux |
| With `clone.defaultRemoteName`, the first remote of a clone is not called `origin`. `--origin origin` comes before that | Tested on 2026-12-31 with Git 2.47 |
| `git clone --no-local` and `git fetch` from a folder need `sh`, as a hook does. The `git.exe` in `mingw64\bin` crashes without it, see below at hooks | Tested on 2026-12-31 on Windows |
| During a conflict of `git cherry-pick`, `git revert`, `git stash pop` or `git merge --squash` there is no `MERGE_HEAD`. `git ls-files --unmerged` knows all of them | Tested |
| On Windows, Git looks through a junction and lists the files behind it as files of the project | Tested on 2026-12-30 |
| For Git on Windows, a junction is a folder, wherever it leads, also when it leads to nothing. So a rule for folders, such as `ignored/`, ignores a junction with this name too. On Linux, such a rule does not ignore a link, and `*.tmp` ignores one on both | Tested on 2026-12-31 with Git 2.47 on Windows and 2.39 on Linux |
| Without `.git/HEAD`, Git does not take a folder for a repository any more, also when all commits are there. With `core.preferSymlinkRefs`, Git itself makes a link of that file | Tested on 2026-12-30 |
| `git fsck` also fails for ordinary repositories: when `origin/HEAD` leads to a branch that is gone, and when a clean up has removed what only the history of a branch still named. `git rev-list --objects` does not, but in a partial clone it downloads one by one what the clone has left out, and fails when nobody can be asked for it. With `GIT_NO_LAZY_FETCH=1`, Git downloads nothing | Tested on 2026-12-30 with Git 2.39 and 2.47 |
| `git update-ref -d refs/remotes/origin/HEAD` deletes the branch that this name leads to | Tested on 2026-12-30 |
| `git status --porcelain -z --ignored=matching --untracked-files=all` names exactly what a rule ignores, a whole folder as one, and also empty ones. It says nothing about repositories inside of the project, and on Windows nothing about paths that are too long | Tested on 2026-12-30 with Git 2.39 and 2.47 |
| `git status` compares the content of files, and starts the filters for that which the settings of the repository name, such as those of Git LFS. So a question can write files, and can start a program that somebody left in a repository | Tested on 2026-12-30 with Git 2.47, with a filter that writes a file |
| `git ls-files --others --ignored --exclude-standard --directory` starts no filters. Like most commands, it starts the program in the setting `core.fsmonitor`, unless `-c core.fsmonitor=false` is given. It names the same, and also folders in which everything is ignored although no rule ignores the folder itself. `git check-ignore --no-index` tells those apart, when the name is given without the `/` at its end. With it, the rules inside of the folder decide too | Tested on 2026-12-30 with about 500 random folders and Git 2.39 and 2.47: together they say the same as `git status` |
| A local `git clone` makes hard links to the files of all commits. When somebody writes into one of them in its place, it is damaged in the original too. With `--no-hardlinks`, nothing is shared. `add-project-copy` needs this, because its design says that a clone shares nothing | Tested on 2026-12-30 with Git 2.47 |
| `git status` writes `.git/index` anew when only the times of files are different. With `GIT_OPTIONAL_LOCKS=0` it does not. Git trusts the time of this file: when it is newer than a change that Git had not seen, the change can stay hidden | Tested on 2026-12-30 |
| `refs/stash` is only the newest stash. The others, and all of their times, are only in its log. `git stash store` writes an entry again, with the time of `GIT_COMMITTER_DATE` | Tested on 2026-12-30 |
| `git format-patch` writes a name with an accent as `=?UTF-8?q?M=C3=BCller?=`, as mails do, and breaks long ones in two | Tested |
| The `git.exe` in the folder `mingw64\bin` of Git for Windows crashes with code 0xC0000005 at a hook when no `sh` is in PATH. The one in the folder `cmd` finds it by itself | Tested |
| Node 22.20 starts a TypeScript file without a build when its imports end in `.ts` and it has only types that can be removed. This needs Node 22.18 or newer | Tested with 22.24.0, and read: https://nodejs.org/docs/latest-v22.x/api/typescript.html |
| `node --test --test-reporter=junit` writes the results of Node's own test tool as JUnit, with the name of each test and of the `describe` around it | Tested on 2026-12-31 with 22.24.0 on Windows and Linux |
| On Windows, `node --run <script>` does not work in a folder whose path has a letter such as ü: it says "Can't find package.json". With 計 it crashes with code 0xC0000005 and says nothing. `npm run`, `node --test` and the asynchronous `cp` of `node:fs/promises` work in both | Tested on 2026-12-31 with 22.24.0. On Linux, `node --run` works there too |
| On Windows, a folder cannot be renamed while a program stands in it or has a file in it open. So renaming it before it is removed is all or nothing | Tested on 2026-12-31 |
| On Linux, a folder can be renamed while a program stands in it or has a file in it open, and that program goes on saving files there by relative paths and by what it has open. `/proc/<pid>/cwd` and `/proc/<pid>/fd` name the folder by its new name at once. For a program of another user, they cannot be read | Tested on 2027-01-01 on Linux |
| On macOS, `lsof -Fpcn` lists for each program where it stands and what it has open, one line for each place, and ends with 1 when it could not see everything | From its manual. Not tried on a Mac, only by the tests on GitHub |
| With `maxRetries`, `rm` of Node begins anew at every level of a folder. When a program uses something deep inside, this takes minutes | Tested on 2026-12-31 on Windows with 22.24.0 |
| `cpSync` of Node 22.24 ends the whole program on Windows with code 0xC0000409 when a path has a letter such as é. Nothing can catch that | Tested on 2026-12-30 |
| The document form of the package `yaml` is good for reading and says where something stands. Do not write a file of a person with it: 01067 becomes 1067, a comment goes away with whatever it is tied to, which is not always what a person means, and with the line ends of Windows a comment has its `\r` twice | Tested on 2026-12-31 with version 2.9.1 |
| Node cannot tell which of the three kinds of links of Windows one is: junction, link to a folder, or link to a file. Everybody may make a junction, also to something that is not there, and the other two need special rights. `FindFirstFileW` names the kind in its answer | Tested on 2026-12-30 with junctions to a folder, to a file and to nothing. The other two kinds read: https://learn.microsoft.com/en-us/windows/win32/fileio/reparse-point-tags |
| Node has no locks for files. `node:sqlite` is in Node since 22.5, and since 22.13 without an option. With `PRAGMA locking_mode = EXCLUSIVE` and `BEGIN EXCLUSIVE`, the operating system gives the file to one program, also when several ask at once, until that program closes it or has ended, also after a crash. Node calls the module experimental and prints a warning at its first use | Tested on 2026-12-30 with Node 22.24 on Windows and Linux, with up to five programs at once and many crashes. Read: https://nodejs.org/docs/latest-v22.x/api/sqlite.html. Not tried on a Mac or a network drive |
| SQLite makes a new file with the usual rights, so on Linux everybody can read it. The second file that it needs while it works (`-journal`) gets the rights of the first one, and holds parts of its old content | Tested on 2026-12-30 in a Linux container |
| When SQLite cannot open a file for writing, it opens it only for reading and does not say so. `BEGIN EXCLUSIVE` works then too, and only a real change fails | Tested on 2026-12-30 on Windows, with a program that held the file, and with a file that may only be read |
| SQLite writes into the file before a change counts. Whoever reads the file itself sees the change already, and after a crash in that moment the next one who opens it takes it back. So only what SQLite itself gives out is certain | Tested on 2026-12-31 in a Linux container under load: 19 of 24 programs that were ended right after a change was seen in the file had lost it |
| On Windows, SQLite cannot open a file whose path is longer than about 250 letters, unless the path begins with `\\?\` | Tested on 2026-12-30 with a path of 307 letters |
| On Linux, a program loses all locks of a file as soon as it closes that file once, also when it had opened it only to read. So the program that has a run must never open its database in another way | Tested on 2026-12-30 in a Linux container, where another program got the run after that. Read: https://www.sqlite.org/howtocorrupt.html, at 2.2 |
| On Windows, a file that is open for writing cannot be read by whoever asks to be alone with it, such as `Get-FileHash`, `Compress-Archive` and `[IO.File]::ReadAllText`. They get an error, and the writer notices nothing. The other way around, a program that opens the file anew for each line gets the error (EBUSY), if one of them is reading then. `Get-Content` and `Copy-Item` get along with both | Tested on 2026-12-30 with Windows PowerShell 5.1 |
| On Windows, a file that anybody has open cannot be replaced by renaming (EPERM). Writing over its text works when the other one allows writing, as `tail -f` of Git for Windows does. `tail -f` shows the new text from its beginning only when it is shorter than the old one, and otherwise only what is longer | Tested on 2026-12-30 |
| When nothing in a program refers to such an open file any more, Node closes it and the lock is gone, also while a promise is still waiting | Tested on 2026-12-30. It made a test fail by chance |
| Whoever reads a file on Windows while another program replaces it by renaming gets the old or the new one, and never half of it. Very rarely, opening it is refused in that moment (EPERM), so try again then. The one who replaces it is refused often | Tested on 2026-12-31 with about 600,000 reads by up to ten programs at once: refused once. A first test with 11,600 reads had not shown it |

## Stopping programs on Windows

Tested on 2026-12-30 with Windows PowerShell 5.1 and Node 22.24.

| Fact | How we know |
|---|---|
| Node ends the programs that it started together with itself, unless they were started with `detached`. On Linux it does not | Tested |
| `Win32_Process.CreationDate` and `Process.StartTime` name the same millisecond for a program | Tested |
| A program cannot work out its own start time well. With 60 starts at once, Node began to count up to 1.4 seconds after the time that Windows names. So ask if a program with this number was there at a time when the number was certain, and do not compare two start times | Tested. It made a test fail by chance |
| The clock of Node can be one or two milliseconds behind the start times that Windows names, for up to a minute at a time. So a program can seem to be started after `spawn` has returned. A comparison to the millisecond took 60 of 723 programs for strangers | Tested on 2026-12-31 on three Windows computers of GitHub. On a computer whose clock ticks each millisecond, it was never seen |
| While a handle to a program is open, Windows gives its number to nobody else. So comparing the start time and ending through the same handle cannot hit a stranger | Read: https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/ns-processthreadsapi-process_information |
| When the home folder of a person has no `AppData\Local`, Windows PowerShell writes its list of modules into the current folder, under `Microsoft\Windows\PowerShell`. A test with a home folder of its own has to make that folder | Tested on 2026-12-31. It left such a folder in this repository |
| `powershell -Command` ends with code 1 when its last command failed, also when the script handled that | Tested. It made a real stop fail halfway |
| When only Claude Code is ended, the command that it runs goes on, in Git Bash and in PowerShell. Between both there are up to three programs of the shell | Tested with version 2.1.358 |
| Listing all programs with `Win32_Process` takes one to three seconds on a busy computer. `CreateToolhelp32Snapshot`, asked by a PowerShell that stays open, takes about 0.1 seconds. Both name the same programs, parents and start times | Tested with 336 and 580 programs |
| A job object without any limits ends nobody and only knows its programs. A program that a member starts is in it too, also when the member ends at once | Tested, also with version 2.1.358 of Claude Code. Read: https://learn.microsoft.com/en-us/windows/win32/procthread/nested-jobs |
| Node puts what it starts into a job object that ends together with Node, but lets the children of these programs leave it. When a program from there is also put into a job object without limits, its children stay in both. So all of them end together with Node, also those that were started with `detached` | Tested. The reason read on the same page |
| A program that is started through `Win32_Process.Create` is in no job object of its caller. One that asks to leave a job object without limits is not started | Read, not tried: https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects |

## Finding programs on Linux and macOS

Tested on 2026-12-30 in a Linux container with Node 22.24. Only the last line was tried on a Mac, on 2026-12-31 on the computers of GitHub.

| Fact | How we know |
|---|---|
| A variable does not mark everything that a session starts. `env -i` starts a program without any, and a program can write over its own | Tested |
| The limits of a program are passed on to everything that it starts, also after `env -i`, `setsid` and the end of the parent. `/proc/<number>/limits` shows them. The manual names the one for locks only for Linux 2.4.0 to 2.4.24, so an odd number there works as a mark today. Without special rights, nobody can raise it again | Tested with Debian. Read: https://man7.org/linux/man-pages/man2/getrlimit.2.html |
| The shells do not agree on the letter for this limit: `ulimit -w` in dash, and `ulimit -x` in Bash | Tested |
| Pausing programs with `SIGSTOP` can freeze a whole macOS computer while others start many programs, such as Git in our tests. It then answers nobody and leaves no log. So on macOS we end programs without pausing them first | Tested with all our tests: with pausing, 9 of 10 computers froze after about a minute, and without it none of 6. Why macOS does this is not known, and it was not tried on a computer of a person |

## Docker and programs that listen

Tested on 2026-12-31 on Windows with Docker 29.10 and many containers.

| Fact | How we know |
|---|---|
| `docker inspect` looks at one container after the other and needs up to half a second for each. `docker ps` needs less than a second for all. Its text "Up 5 seconds" is enough to see who was started a moment ago | Tested |
| `RestartCount` counts only what Docker started again by itself. A healthy container can have 1, from a restart of Docker itself. One that never runs for long soon has hundreds. `FinishedAt` and `StartedAt` name the last stop and the last start to the millisecond, also after somebody else stopped and started it | Tested with containers of our own |
| `docker ps` always lists a container that waits for its next start, as "Restarting (1) 5 seconds ago". More than 700 questions while one restarted had no wrong answer | Tested |
| `netstat -ano` on Windows translates the word for a program that listens. The address of its other side is always `0.0.0.0:0` or `[::]:0` | The address tested. That the word is translated was not tried. A list of all needs about 0.1 seconds |
| On a computer that somebody works with, dozens of programs can listen on a port. Those that were there at the start all stayed for 15 minutes, and short ones of tests came and went | Counted once, so this is only an example |

## GitHub

Read on 2026-12-29.

| Fact | How we know |
|---|---|
| Pages is free for public repositories. For private ones it needs a paid plan, and the website is public even then | Read: https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages |
| A website may have 1 GB and about 100 GB of traffic a month. It must not be mainly a shop or a paid online service. We take from this that a page about a free program is allowed | Read: https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits |
| GitHub records the internet address of each visitor | Read: the first page above |
| The address of a project has its name in the path: `<account>.github.io/<repository>/` | Read: the first page above |
| Tests on normal test computers are free for public repositories. A private one on the free plan has 12 dollars a month. A minute costs 0.006 dollars on Linux, 0.010 on Windows and 0.062 on macOS, and each job is rounded up to a whole minute | Read: https://docs.github.com/en/billing/concepts/product-billing/github-actions and https://docs.github.com/en/billing/reference/actions-runner-pricing |
| When the amount is used up, everything stops if the account has no way to pay. If it has one, GitHub charges for more, unless a budget has "Stop usage when budget limit is reached" | Read: the first page above, and https://docs.github.com/en/billing/how-tos/set-up-budgets |
| The names `windows-latest`, `macos-latest` and `ubuntu-latest` stand for Windows Server 2025, macOS 26 on Apple's own chips and Ubuntu 24.04 today | Read: https://docs.github.com/en/actions/reference/runners/github-hosted-runners |
| Rules for a branch need a public repository or a paid plan. For a person that is GitHub Pro | Read: https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets |
| GitHub can take such a rule for a private repository and not follow it. The website says so to an organization without a paid plan. So a rule that is there does not prove that it works | Read in a public question: https://github.com/orgs/community/discussions/184363 |
| A required check counts as passed when its job was left out by a condition, or because a job that it waits for failed | Read: https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/collaborating-on-repositories-with-code-quality-features/troubleshooting-required-status-checks |
| For a required check, GitHub looks only at the newest run of each workflow. So a push and a proposed change need workflows of their own when they check different systems | Read: the same page |
| The message of a merge on GitHub has the number and the title of the proposed change, unless a setting says something else. So words from the website can get into the main branch | Read: https://docs.github.com/en/rest/repos/repos, at `merge_commit_title` and `merge_commit_message` |
| A job from a shared workflow is called `<job that starts it> / <job>`, also as a required check | Seen in the public answers of GitHub for its own repository actions/setup-node |
| The search for secrets runs by itself and for free in public repositories. Private ones of a person do not have it. For private ones of an organization it is part of a paid product | Read: https://docs.github.com/en/code-security/concepts/secret-security/about-secret-scanning |
| Private reports of security problems work only in public repositories, and have to be turned on. The button is in the tab "Security and quality" | Read: https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/configure-vulnerability-reporting/configuring-private-vulnerability-reporting-for-a-repository |
| The mail address that GitHub gives out for commits is `<number>+<account>@users.noreply.github.com` for accounts since July 2017 | Read: https://docs.github.com/en/account-and-profile/reference/email-addresses-reference |
| Steps of others should be pinned by the full fingerprint of a commit. A setting of the repository can demand it | Read: https://docs.github.com/en/actions/reference/security/secure-use and https://docs.github.com/en/rest/actions/permissions |
| While GitHub Actions is turned off, the answer about its settings may have only `enabled` | Read: https://docs.github.com/en/rest/actions/permissions |
| A lock file for workflows is newer and stronger, because it also covers the steps inside of steps. It is made by `gh actions-lock`. The three steps that we use have none inside | Read: https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles, and the files of these steps |
| `gh api --include` prints the status and the headers before the answer. `gh` ends with code 4 when nobody is signed in, and asks nothing with `GH_PROMPT_DISABLED` | Read: https://cli.github.com/manual/gh_api, its page on exit codes, and its code. Not tried with a real account |

## Websites

Looked at in a browser on 2026-12-29.

| Fact | How we know |
|---|---|
| The website of Conflux is https://cflx.dev, in three languages, and comes from Cloudflare. GitHub Pages is off in its repository | Seen in the answers of the server and of GitHub |
| Its front page has: one sentence and a sketch of a run, three basic ideas, what goes wrong without it, five steps as boxes, a comparison with a single agent, for whom and for whom not, three commands, a demo, questions and documents | Seen |
| https://designedtoscale.app shows its lessons as SVG in an isometric view, without a 3D engine. The devices in it are pictures. It has back, next, a line of steps, replay, pause and keys, and no step comes by itself | Seen, and looked up in the page |
| Astro builds plain pages for GitHub Pages and needs the name of the repository as `base`. Links inside the site need it too | Read: https://github.com/withastro/docs/blob/main/src/content/docs/en/guides/deploy/github.mdx |
| `actions/deploy-pages` 5.0.1 needs the rights `pages: write` and `id-token: write`, and no files of the repository. `actions/upload-pages-artifact` 5.0.1 leaves out every file whose name begins with a dot, and pins its own step, so it works where only pinned steps are allowed | Read on 2026-12-31: https://github.com/actions/deploy-pages and https://github.com/actions/upload-pages-artifact |
| Starlight, its theme for documents, reads only from its own folder `src/content/docs` | Read in its code: https://github.com/withastro/starlight/blob/main/packages/starlight/src/loaders.ts |
| Since version 7, Astro reads Markdown with its own Sätteri and no longer with remark. Version 7.3.8 is the newest that runs with Node 22.20. From 7.4 on, it needs Node 22.23.4 | Tested on 2026-12-31 with 7.3.8 and Node 22.20, and read: https://docs.astro.build/en/guides/upgrade-to/v7/ and the package files |
| Astro tells its makers about each build, unless `ASTRO_TELEMETRY_DISABLED` is set | Read in its code on 2026-12-31 |
| Astro puts the code of pages into other files before it runs them. So `import.meta.dirname` in it names a folder inside of `dist/` | Tested on 2026-12-31 |
| A plain Linux container without special rights cannot install the libraries that a browser needs. The package `@sparticuz/chromium` brings along Chromium with these libraries, and starts there in two seconds. Its settings name the fonts in `/tmp`, and without any font each text on a page has no height | Tested on 2026-12-31 in a container with Debian 12 |
| Astro and Vite keep files of their own in `node_modules`, and replace a whole folder there by renaming it. When several builds share the packages, Windows can refuse that (EPERM), and the build crashes. With `cacheDir` in both settings, each build has its own | Tested on 2026-12-31 on Windows, by another session: with four builds at the same time, 1 of 10 rounds crashed |
| Vitest sets variables such as `BASE_URL` and `NODE_ENV` for itself. A program that a test starts gets them too, and Astro takes them for its own settings | Tested on 2026-12-31: a page had the wrong address, and the development server gave no pages |
| "localhost" stands for two addresses, 127.0.0.1 and ::1. Two programs can have the same port, one at each, and a browser may ask the wrong one | Seen on 2026-12-31 on Windows |
| When tests of one file run at the same time, the shared `expect` of Vitest forgets which test is running as soon as another one ends. `expect.poll` then fails with "must be called inside a test". The `expect` that each test gets, as in `async ({ expect }) =>`, knows its test. The same goes for `onTestFinished`: the shared one tidied up for a test when another one ended | Tested on 2026-12-31 with Vitest 5.1.2, and read in its code |
| In a page that Chrome shows as a phone for a test, `Input.synthesizeScrollGesture` scrolls nothing and reports no mistake. Touch events, one after the other (`Input.dispatchTouchEvent`), scroll like a finger | Tested on 2026-12-31 on Windows with Playwright 1.66.1, on a page with a scene and on one without |
| A pause of an animation in the browser takes effect with the next picture that is drawn, and until then its place can still change a little | Seen on 2026-12-31 in Chrome |
