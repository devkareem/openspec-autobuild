# OpenSpec Autobuild

**This is a plan and its first piece, and nothing is released yet.** The program will build, test and review your planned OpenSpec changes one after another, while you are away. So far it can list the changes that are left, and try the coding agent that will do the work.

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

To see if Claude Code can work on this computer without you:

```bash
node <folder of this repository>/dist/cli/index.js builder
```

It starts one tiny session with your own sign-in, and says if everything is ready, or what is missing and what to do. This uses a little of your plan, about one cent at the prices of the API. If an API key is set in the terminal, it says which of the two pays. With `--pays key` the key does.

## How it will work

1. You plan your changes with OpenSpec, and answer the open questions once.
2. The program builds one change after another with a coding agent, such as Claude Code, in a copy of your project.
3. It runs the checks itself. A new session, which did not build the change, tries to prove it wrong.
4. You get a branch, with a report of what was proven and what was not. It never pushes or publishes anything.

[docs/PRODUCT.md](docs/PRODUCT.md) has the whole plan, with what is promised and what is not. [docs/LESSONS.md](docs/LESSONS.md) says what a first unattended build taught us.

## Questions, problems and ideas

- **Somebody can do harm with it?** Report it privately, and not in a public form. [SECURITY.md](SECURITY.md) says how.
- **Something does not work, or you have an idea?** Open the tab "Issues" and choose a form.
- **You want to change something?** [CONTRIBUTING.md](CONTRIBUTING.md) says how.

## License

MIT, see [LICENSE](LICENSE).
