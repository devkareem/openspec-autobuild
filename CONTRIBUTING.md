# Help with OpenSpec Autobuild

Thank you for looking. This is an early project, so ask with a form under "Issues" before you put much work into something. [docs/PRODUCT.md](docs/PRODUCT.md) says what is planned and what is not. A way to do harm with the program belongs in a private report, see [SECURITY.md](SECURITY.md).

## Start

You need Node 22.20 or newer, Git, and [pnpm](https://pnpm.io). In your copy of the repository:

```bash
pnpm install
pnpm check
```

`pnpm check` runs lint, types and all tests. The tests make their own projects in the temporary folder of your computer, and need no account and no key.

## Search for private things before each push

This repository is public or will be. What was pushed once can be read by others, also after it was deleted. So this is searched before each push: all files, all commit messages and the whole history.

1. Make the file `.autobuild/private-names.txt` with one name on each line: customers, projects, people. Git ignores it, and it must never get into the repository. If you have no private names, leave it empty. A line that begins with `#` is a note.
2. Turn the search on for your copy:

   ```bash
   pnpm hook:on
   ```

   The search belongs to the files of the project. So it does not run while you are on an older branch without the folder `.githooks`.

Keys, mail addresses and home folders are found without a list. To search at any time, also what is not committed yet:

```bash
pnpm search:private
```

No search can read a picture. Look at each one yourself.

Your commits show your name and your mail address. GitHub gives out an address for this that shows nothing: turn on "Keep my email addresses private" at <https://github.com/settings/emails>, and set the address that it shows there with `git config user.email`.

## When the search finds something

A new commit that removes it does not help, because the old commits are sent along. While they are only on your computer, make one new commit out of the present state:

1. Remove the private thing from your files.
2. Put your commits together. This keeps your files as they are:

   ```bash
   git reset --soft origin/main
   git commit -a -m "What you changed"
   ```

3. Search again with `pnpm search:private`.

If a key was ever pushed, make a new one and turn the old one off first. If the search is wrong and the text belongs to nobody, add it to the lists at the top of `scripts/repository/private-things.ts`, in the same change.

## Propose a change

The branch `main` changes only through a proposed change.

1. Make a branch, such as with `git switch -c my-change`.
2. Write a test that fails without your change.
3. Run what GitHub will run too:

   ```bash
   pnpm format:check
   pnpm check
   pnpm specs
   ```

   `pnpm format` repairs the format.

4. Push the branch and open a pull request. GitHub runs all checks on Windows, macOS and Linux, and shows each system on its own. "Not checked" means that nobody knows. It never means passed.

When a test fails on a system that you do not have, open the check of that system. It shows the output, and keeps it as a download at the bottom of the page for 14 days.

## For the owner

`pnpm github` compares the settings of the repository on GitHub with [.github/repository.json](.github/repository.json). It uses GitHub's command `gh` with your sign-in, shows every difference, and changes nothing without a "yes". If the repository does not exist yet, it offers to make a private one, and to do the first push.
