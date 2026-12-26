# Facts we build on

Checked on 2026-12-26. "Tested" means that we ran it on Windows. "Read" means that we read the page. Pages were read by a tool, partly as a summary, so read the original again before you rely on the wording.

## OpenSpec 2.4.2

| Fact | How we know |
|---|---|
| `openspec init` offers 87 agents | Tested, counted in its help |
| `openspec list --json`, `status --change <name> --json` and `instructions apply --change <name> --json` give everything a scan needs | Tested |
| A change has no field for "needs another change". Known fields are schema, preset, created, goal, affected_areas, initiative, skip_specs and retire_capabilities | Read in its code |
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
