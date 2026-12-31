# Help with OpenSpec Autobuild

Thank you for looking. This is an early project, so ask with a form under "Issues" before you put much work into something. [docs/PRODUCT.md](docs/PRODUCT.md) says what is planned and what is not. A way to do harm with the program belongs in a private report, see [SECURITY.md](SECURITY.md).

## Start

You need Node 22.20 or newer, Git, and [pnpm](https://pnpm.io). In your copy of the repository:

```bash
pnpm install
pnpm check
```

`pnpm check` runs lint, types and all tests. The tests make their own projects in the temporary folder of your computer, and need no account and no key. Those of the website open it in a browser: Chrome or Edge on Windows and a Mac, and one that `pnpm install` brings along on Linux.

## Search for private things before each push

This repository is public or will be. What was pushed once can be read by others, also after it was deleted. So this is searched before each push: all files, all commit messages, who wrote them, and the whole history.

1. Make the file `.autobuild/private-names.txt` with one name on each line: customers, projects, people. Git ignores it, and it must never get into the repository. If you have no private names, leave it empty. A line that begins with `#` is a note. Save it as UTF-8.
2. Turn the search on for your copy:

   ```bash
   pnpm hook:on
   ```

To search at any time, also what is not committed yet:

```bash
pnpm search:private
```

It says what a push of your branch would say. Tags are searched when you push them. This is what it finds, also in the way that links, JSON, HTML, Markdown, mails and the output of Git write it:

- **A name from your list**, everywhere, also inside of other words, in capital or small letters, and with any signs between its words. `Blue Heron` finds `blue-heron`, `com.blue.heron` and `myBlueHeronApp`.
- **Mail addresses.**
- **Home folders** with the name of a person, in a full path or one that begins with `..`.
- **Keys**: those that begin like common ones, long random signs, and random signs of 16 or more behind `key`, `token`, `secret`, `credential`, `bearer`, `authorization`, `auth` or `salt`.
- **Passwords** with a letter and a number, of 8 signs or more, behind `password`, `passwd`, `passwort`, `passphrase`, `passcode`, `pwd`, `pass` or `pw`, and those in an address.

Such a word can be a part of a name, as in `DB_PASS`.

It does not find these, so look for them yourself:

- What a picture shows, and what is packed, such as in a ZIP file or in base64.
- A name in another spelling. Write each one on a line of its own, such as one without accents. Write the spaces too, because `blueheron` on the list does not find `Blue Heron`.
- A password without a letter or without a number, a short one, or one that is not directly behind such a word.
- A password with a bracket or a comma that has no quotes and stands in the middle of a line.
- A few random keys and passwords, because they look like a name in code by chance. That is about 1 of 200 with 20 letters and numbers, and 3 of 100 with 16 signs of all kinds and no quotes.
- A home folder inside of a folder of the project, such as in a list of the files of a backup.

Your commits show your name and your mail address. GitHub gives out an address for this that shows nothing: turn on "Keep my email addresses private" at <https://github.com/settings/emails>, and set the address that it shows there with `git config user.email`.

## When the search finds something

The message says what to do for each thing that it found. If it is in your commits, a new commit that removes it does not help, because the old ones are sent along. Remove it from your files, and run:

```bash
pnpm one-commit "What you changed"
```

This makes one new commit out of all commits of your branch that the main branch does not have. It has your files as they are then, also new ones, and shows the name and address that are set then. The work of others stays. The old commits stay on your computer, and the command says how to get them back. Before the first push of all, it does the same with the whole main branch. You can run it as often as you like.

- **A key was pushed before?** Turn it off and make a new one, before anything else.
- **It is in the main branch on GitHub already?** Then everybody who can see the repository can read it, and no push takes it back. The search lists it and lets your push through. Before a private repository becomes public, this is the time for a new one with a new history.
- **A name is only a part of an ordinary word?** Write more of it on your list, such as the first and the last name.
- **A mail address or a home folder belongs to nobody?** Add it to the lists at the top of `scripts/repository/forms.ts`, in the same change. Then everybody can see the decision.
- **Something only looks like a key?** Write it in another way, such as in two pieces.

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

When a test fails on a system that you do not have, open the check of that system. It shows the output, and keeps it as a download at the bottom of the page for 14 days. The finished website of each proposed change is there too, so that everybody can look at it before.

## For the owner

`pnpm github` compares the settings of the repository on GitHub with [.github/repository.json](.github/repository.json). It uses GitHub's command `gh` with your sign-in, shows every difference, and changes nothing without a "yes". If the repository does not exist yet, it offers to make a private one, and to do the first push.
