## Why

Many people have VS Code open all day and the dashboard not. They notice late that a run needs them, and they copy names of files and branches from the page into the editor by hand. An extension can show the state where they already look, and open what the page can only name.

## What Changes

- Add an extension for VS Code and the editors that are built on it.
- Show the state of the run in the status bar.
- Say when a run needs the person, has ended or has crashed.
- Show the page of the dashboard in a side panel.
- Open the files, the comparison and the branch of a finished change.

Out of scope: replacing the dashboard, screens of its own, building without the installed program, extensions for other editors, and messages while the editor is closed.

Depends on open point 7 of docs/PRODUCT.md. Without the answer, the extension can be built and installed from a file, but not published.

## Capabilities

### New Capabilities
- `vscode-extension`: shows a run in the editor and opens its results there

### Modified Capabilities
- `progress-dashboard`: its page can be shown inside of an editor

## Impact

`vscode/`, with its own list of packages and not part of the installed program, one more job in the checks of `.github/`, and the server of the dashboard.
