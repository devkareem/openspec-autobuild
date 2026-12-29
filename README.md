# OpenSpec Autobuild

Plan your OpenSpec changes, answer the open questions once, and let them be built, tested and reviewed one after another while you are away.

**This is a plan and its first piece.** So far the program can only list the changes that are left. It cannot build anything yet, and it is not published. Start with [docs/PRODUCT.md](docs/PRODUCT.md).

## Try what is there

You need Node 22.20 or newer, pnpm, Git, and OpenSpec 2.0.0 or newer in your project or on your computer.

```bash
pnpm install
pnpm build
```

Then go to the folder of a project that uses OpenSpec, and start the program from there:

```bash
node <this folder>/dist/cli/index.js scan
```

It lists every unfinished change with its state, its tasks, and what stops it. It changes nothing. With `--json`, agents and scripts get the same as JSON.
