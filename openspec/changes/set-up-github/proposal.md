## Why

The program has to work on Windows, macOS and Linux, and several planned changes must be tested on all three. One computer has only one of them. GitHub has test computers for all three, and people who want to look, ask or help later need a place too. This change prepares that place, private at first.

## What Changes

- Run all checks on three systems for every proposed change.
- Search all files and the whole history for private names, addresses and keys before anything is pushed.
- Write what a visitor of the repository needs: the front page, how to help, how to report a security problem, forms for problems and ideas.
- Add one script that shows the settings of the repository, and makes them after a yes: description, topics, protected main branch, search for secrets.
- Keep everything private until the owner decides to publish.

Out of scope: the website (`add-website`), the package, the license and making anything public (`prepare-first-release`).

Depends on a part of open point 5 of docs/PRODUCT.md: which account owns the private repository. Name and account can still change later, because GitHub can rename and move a repository.

## Capabilities

### New Capabilities
- `project-repository`: keeps the project on GitHub, checks each change on three systems, and lets nothing private get there

### Modified Capabilities

None.

## Impact

`.github/`, `scripts/`, README.md, CONTRIBUTING.md and SECURITY.md. Uses the free part of GitHub's test computers.
