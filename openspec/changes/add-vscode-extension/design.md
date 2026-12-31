## Context

See proposal.md. The dashboard reads the files of a run and gives them out on 127.0.0.1 with a secret part in its address. `status --json` has the same words and numbers. The extension is a second window onto both and has no truth of its own.

What the documents of VS Code say was read on 2026-12-31 and is not tried yet:

- A panel can show a page of this computer in a frame. `asExternalUri` gives the address for it, also when the project is on another computer or in WSL.
- `vscode.changes` opens a comparison of many files at once.
- An extension can be packed into one file and installed from it, without a store.
- A project that is not trusted runs in a restricted mode, and an extension says what it does there.

## Goals / Non-Goals

**Goals:** small enough to stay correct for years. When the dashboard gets a new part, the panel has it too.

**Non-Goals:** screens that exist only in the editor, and support for old versions of VS Code.

## Decisions

- **The panel shows the page of the dashboard in a frame.** The other way was to draw the screens again with the parts of the editor. That would be two screens to build, test and keep the same.
- **The frame is tried first,** because the server checks `Host` and `Origin`, and the panel is another origin. The server allows only the origin of such a panel to show it. If that cannot be told apart safely from another web page, the panel shows the state from `status` and opens the page in the browser, and the spec is changed before anything else is built.
- **`status --json` is the only source of the status bar and the messages.** The extension calls the installed program and reads no file of a run itself, so a new format of these files does not break it. It asks every ten seconds while a run works and every minute otherwise.
- **What was already said is kept by the editor** for each project, with the number of the event. So it is not said again in another window or after a restart.
- **Comparisons use the commits of the run** in the person's repository, and the Git extension that every VS Code has. Nothing is checked out for that.
- **The extension works where the project is,** so in WSL or on another computer it talks to the program there.
- **`vscode/` has its own list of packages,** as `site/` has. Nothing of it is in the program that people install.
- **It is packed into one file by the checks.** From open point 7 follows if that file is only attached to a release, or also published in the store of VS Code and in Open VSX, which editors such as Cursor use.

## Risks / Trade-offs

- [The editor changes how panels work] → The tests run with the oldest supported and the newest version, once a week too.
- [Program and extension have different versions] → The JSON of `status` has a version. An unknown one leads to one sentence and not to a wrong state.
- [Too many messages] → Only three events have one: it needs you, it ended, it crashed.
- [Two buttons for the same thing] → Stop, continue and retry are only on the page.
