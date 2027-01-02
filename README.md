# OpenSpec Autobuild

**This is a plan and its first piece, and nothing is released yet.** The program will build, test and review your planned OpenSpec changes one after another, while you are away. So far it can list the changes that are left, try the coding agents that can do the work, plan the order, find and try the checks of your project, and make the copy of it that the work happens in.

To try that, you need Node 22.20 or newer, pnpm, Git, and OpenSpec 2.0.0 or newer in your project or on your computer. In a copy of this repository:

```bash
pnpm install
pnpm build
```

Then go to the folder of a project that uses OpenSpec, and start the program from there:

```bash
node <folder of this repository>/dist/cli/index.js scan
```

It lists every unfinished change with its state, its tasks, and what stops it. It changes nothing. With `--json`, agents and scripts get the same as JSON.

To see if Claude Code and Codex can work on this computer without you:

```bash
node <folder of this repository>/dist/cli/index.js builder
```

It starts one tiny session with each of them, with your own sign-in. For each it says if it is ready, who pays, and what it cannot do, or what is missing and what to do. One of the two is enough. This uses a little of your plans. For Claude Code, that is about one cent at the prices of the API, and Codex does not say what it costs. With `--pays key`, the API keys in the terminal pay: `ANTHROPIC_API_KEY` for Claude Code, and `CODEX_API_KEY` for Codex.

[docs/add-a-builder.md](docs/add-a-builder.md) says how to add another agent.

To plan the order in which your changes are built:

```bash
node <folder of this repository>/dist/cli/index.js plan
```

A session of your coding agent reads a copy of all unfinished changes, and says which ones need each other and why. The program adds what follows from the specs, sorts them, and writes the plan into `openspec/autobuild.yaml`. Its cost depends on how much you have planned. With Claude Code, it stops at 5 dollars at the prices of the API, unless you allow more with `--dollars`. After that, only a new change needs another session for this.

A second session finds the commands that check your project, such as lint and tests, with the same limit. The program tries each of them once, in a copy of your last commit that it throws away. If one fails already, you choose to repair it first or to leave it out. If one erases data, such as a local database, it is not run before you agree. After a commit, a session looks at these commands again, and all of them are tried again, because they can do something else by then.

The file belongs to you. Change what you want, and start `plan` again: it checks the file and shows the plan, and your order, your values and your comments stay. When you agree, approve it with the code that `plan` shows:

```bash
node <folder of this repository>/dist/cli/index.js approve <code>
```

Nothing is built yet. Later, a run will start only from an approved plan. [docs/plan-file.md](docs/plan-file.md) explains every field.

A run never works in your own folder. To see the copy that it gets:

```bash
node <folder of this repository>/dist/cli/index.js copy
```

The copy starts from your last commit and gets a new folder in your home folder under `.openspec-autobuild`, or in the one that `--folder` names. It shares nothing with your repository and has no address to push to. Files that Git ignores, such as `.env`, and variables of your terminal get there only when the approved plan names them. `plan` and `copy` list what is left out. When you start `copy` again, it goes on with the copy that is there, and says what is different in it. What a run finishes comes back as one branch of its own, and nothing else in your repository changes.

```bash
node <folder of this repository>/dist/cli/index.js clean
```

removes the copy again, and what is left when a try of your checks was interrupted. Close what you have open in it first, also a terminal that stands there. It only removes a plain copy: one repository with nothing in progress, no file that is not committed and no stash, and only commits that a branch of yours has. Every other copy stays, such as one in which a session has made another repository. Then it names the reason and the folder, and you can take what you need out of it and delete it yourself.

## How it will work

1. You plan your changes with OpenSpec, and answer the open questions once.
2. The program builds one change after another with a coding agent, such as Claude Code or Codex, in a copy of your project.
3. It runs the checks itself. A new session, which did not build the change, tries to prove it wrong.
4. You get a branch, with a report of what was proven and what was not. It never pushes or publishes anything.

[docs/PRODUCT.md](docs/PRODUCT.md) has the whole plan, with what is promised and what is not. [docs/LESSONS.md](docs/LESSONS.md) says what a first unattended build taught us.

## The website

`site/` holds the website of the project. It tells a run in ten steps that move at your pace, with three short scenes about trouble and safety, and shows the documents of `docs/`. It is on https://devkareem.github.io/openspec-autobuild/, and every change of the main branch that passed all checks updates it. To look at your own version on your computer:

```bash
pnpm site:build
pnpm site:preview
```

## Questions, problems and ideas

- **Somebody can do harm with it?** Report it privately, and not in a public form. [SECURITY.md](SECURITY.md) says how.
- **Something does not work, or you have an idea?** Open the tab "Issues" and choose a form.
- **You want to change something?** [CONTRIBUTING.md](CONTRIBUTING.md) says how.

## License

MIT, see [LICENSE](LICENSE).
