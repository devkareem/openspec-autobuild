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
| Without a folder `openspec`, it can take the changes of a "store" elsewhere on the computer. `root.source` in the answer says so | Tested on 2026-12-29 with a store in a temporary folder |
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
| `total_cost_usd` and `modelUsage` in the last event of a continued session include everything before it. `usage` has only the last part. So the cost of a run is the last number of each session, added up | Tested on 2026-12-29 with version 2.1.358, in the logs of 8 finished changes |
| A `PreToolUse` hook gets each command before it runs, and refuses it with exit code 2. The session reads the reason and goes on in another way | Tested on 2026-12-27, for `timeout` and `kill` in Git Bash |
| After a usage limit, the last event can say `is_error: true` and still have the subtype `success`. Look at `is_error` | Read: https://code.claude.com/docs/en/headless |
| The sandbox works on macOS, Linux and WSL2, not on Windows itself. The page says that it is not a security boundary, and that commands can still read most files | Read: https://code.claude.com/docs/en/sandboxing |
| In a dev container, a run can work without permission questions. The login inside the container can still be read by the project | Read: https://code.claude.com/docs/en/devcontainer |
| Others may not offer Claude.ai login in their own product, or collect or pass on such logins. The page also says that this does not stop a person from signing in to the unmodified Claude Code with their own subscription. It does not mention tools that start it by script | Read: https://code.claude.com/docs/en/legal-and-compliance |
| "Claude Code" and "Anthropic" may not be part of a product name | Same page |

## Codex

| Fact | How we know |
|---|---|
| `codex exec` runs without a person. `--json` shows the progress, `codex exec resume <id>` continues, `--output-schema` gives a structured answer | Read: https://learn.chatgpt.com/docs/non-interactive-mode |
| It starts read-only. Other modes are `workspace-write` and `danger-full-access` | Read: https://learn.chatgpt.com/codex/sandboxing |
| It has a sandbox on Windows itself | Read: https://learn.chatgpt.com/codex/windows/windows-sandbox |
| An API key is recommended for automation. The page advises against a ChatGPT login for public repositories | Read: the page on non-interactive mode |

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
| During a conflict of `git cherry-pick`, `git revert`, `git stash pop` or `git merge --squash` there is no `MERGE_HEAD`. `git ls-files --unmerged` knows all of them | Tested |
| `git format-patch` writes a name with an accent as `=?UTF-8?q?M=C3=BCller?=`, as mails do, and breaks long ones in two | Tested |
| The `git.exe` in the folder `mingw64\bin` of Git for Windows crashes with code 0xC0000005 at a hook when no `sh` is in PATH. The one in the folder `cmd` finds it by itself | Tested |
| Node 22.20 starts a TypeScript file without a build when its imports end in `.ts` and it has only types that can be removed. This needs Node 22.18 or newer | Tested with 22.24.0, and read: https://nodejs.org/docs/latest-v22.x/api/typescript.html |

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
| Starlight, its theme for documents, reads only from its own folder `src/content/docs` | Read in its code: https://github.com/withastro/starlight/blob/main/packages/starlight/src/loaders.ts |
