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

## GitHub

Read on 2026-12-29.

| Fact | How we know |
|---|---|
| Pages is free for public repositories. For private ones it needs a paid plan, and the website is public even then | Read: https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages |
| A website may have 1 GB and about 100 GB of traffic a month. It must not be mainly a shop or a paid online service. We take from this that a page about a free program is allowed | Read: https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits |
| GitHub records the internet address of each visitor | Read: the first page above |
| The address of a project has its name in the path: `<account>.github.io/<repository>/` | Read: the first page above |
| Tests on normal test computers are free for public repositories. A private one on the free plan has 12 dollars a month. A minute costs 0.006 dollars on Linux, 0.010 on Windows and 0.062 on macOS | Read: https://docs.github.com/en/billing/concepts/product-billing/github-actions |
| Rules for a branch need a public repository or a paid plan | Read: https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets |
| The search for secrets runs by itself in public repositories. Private ones of a person do not have it | Read: https://docs.github.com/en/code-security/concepts/secret-security/about-secret-scanning |
| Steps of others should be pinned by the full fingerprint of a commit | Read: https://docs.github.com/en/actions/reference/security/secure-use |

## Websites

Looked at in a browser on 2026-12-29.

| Fact | How we know |
|---|---|
| The website of Conflux is https://cflx.dev, in three languages, and comes from Cloudflare. GitHub Pages is off in its repository | Seen in the answers of the server and of GitHub |
| Its front page has: one sentence and a sketch of a run, three basic ideas, what goes wrong without it, five steps as boxes, a comparison with a single agent, for whom and for whom not, three commands, a demo, questions and documents | Seen |
| https://designedtoscale.app shows its lessons as SVG in an isometric view, without a 3D engine. The devices in it are pictures. It has back, next, a line of steps, replay, pause and keys, and no step comes by itself | Seen, and looked up in the page |
| Astro builds plain pages for GitHub Pages and needs the name of the repository as `base`. Links inside the site need it too | Read: https://github.com/withastro/docs/blob/main/src/content/docs/en/guides/deploy/github.mdx |
| Starlight, its theme for documents, reads only from its own folder `src/content/docs` | Read in its code: https://github.com/withastro/starlight/blob/main/packages/starlight/src/loaders.ts |
