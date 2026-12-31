# OpenSpec Autobuild

**This is a plan and its first piece, and nothing is released yet.** The program will build, test and review your planned OpenSpec changes one after another, while you are away. So far it can list the changes that are left, and try the coding agents that can do the work.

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

## How it will work

1. You plan your changes with OpenSpec, and answer the open questions once.
2. The program builds one change after another with a coding agent, such as Claude Code or Codex, in a copy of your project.
3. It runs the checks itself. A new session, which did not build the change, tries to prove it wrong.
4. You get a branch, with a report of what was proven and what was not. It never pushes or publishes anything.

[docs/PRODUCT.md](docs/PRODUCT.md) has the whole plan, with what is promised and what is not. [docs/LESSONS.md](docs/LESSONS.md) says what a first unattended build taught us.

## The website

`site/` holds the website of the project. It tells a run in ten steps that move at your pace, with three short scenes about trouble and safety, and shows the documents of `docs/`. It is not published yet, so build it and look at it on your computer:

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
