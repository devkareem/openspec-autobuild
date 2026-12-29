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

1. Make the file `.autobuild/private-names.txt` with one name on each line: customers, projects, people. Git ignores it, and it must never get into the repository. If you have no private names, leave it empty. A line that begins with `#` is a note. Save it as UTF-8. A name with up to four letters is found only as a word of its own, and a longer one also inside of other words. So write full names.
2. Turn the search on for your copy:

   ```bash
   pnpm hook:on
   ```

   If you have hooks of your own, this command changes nothing, and says how to keep both. The search belongs to the files of the project. So it does not run while you are on an older branch without the folder `.githooks`.

The forms of common keys, mail addresses and home folders are found without a list. A password or a key without a form of its own is not. To search at any time, also what is not committed yet:

```bash
pnpm search:private
```

No search can read a picture. Look at each one yourself.

Your commits show your name and your mail address. GitHub gives out an address for this that shows nothing: turn on "Keep my email addresses private" at <https://github.com/settings/emails>, and set the address that it shows there with `git config user.email`.

## When the search finds something

The message says what to change for what it found: a file, a commit, the name of a branch, a tag, or who wrote a commit. The rest of this part is about commits.

### It is in the commits of your branch

A new commit that removes it does not help, because the old commits are sent along. So make one new commit out of all commits of your branch:

1. Remove the private thing from your files. Then look at `git status`: everything that it lists goes into the new commit, also new files. If the message is about who wrote the commits, set another name or address first, with `git config user.name` or `git config user.email`.
2. Put your commits together. This goes back to where your branch began, so the work of others stays:

   ```bash
   git reset --soft $(git merge-base origin/main HEAD)
   git add -A
   git commit -m "What you changed"
   ```

   It works in PowerShell and in the shells of macOS, Linux and Git, but not in the old command prompt of Windows.

3. Search again with `pnpm search:private`, and push. If the branch was pushed before, push it with `--force-with-lease`.

If a key was ever pushed, turn it off and make a new one, before anything else.

### When nothing was pushed yet

Before the first push of all, the main branch can still get a new history. Go to the branch `main`, remove the private thing from your files, and look at `git status`: everything that it lists goes into the new commit. Then run:

```bash
git branch -m main old
git checkout --orphan main
git add -A
git commit -m "Start"
```

The main branch then has one commit with your files as they are. It shows the name and the address that are set now. The old commits stay on this computer, in the branch `old`. Never push that one.

### It is in the main branch already

Then everybody who can see the repository can read it, and no push takes it back. The search lists it and lets your push through. If it is a key, turn it off and make a new one. Before a private repository becomes public, this is the time for a new one with a new history.

### The search is wrong

- A mail address or a home folder that belongs to nobody: add it to the lists at the top of `scripts/repository/private-things.ts`, in the same change. Then everybody can see the decision.
- A name from your list that is a part of an ordinary word, or a word itself: write more of it on the list, such as the first and the last name.
- Something that only looks like a key: write it in another way, such as in two pieces.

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
