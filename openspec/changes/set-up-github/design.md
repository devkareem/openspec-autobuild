## Context

See proposal.md. What GitHub offers for free is in docs/FACTS.md. Tests on macOS are part of `add-safe-workspace`, `add-build-loop` and `add-agent-skill`, so this change comes early.

## Goals / Non-Goals

**Goals:** a red mark when something breaks on a system that nobody here has. No surprise when the repository becomes public.

**Non-Goals:** a community before there is a program. Discussions, sponsors and a roadmap page can come later.

## Decisions

- **Private first, public at the end.** Pushing to a private repository is still sending something away, so the owner says yes to it once, for this repository.
- **The list of private names is not in the repository,** because it would give them away. It is a file on the owner's computer that Git ignores. A hook uses it before each push. On GitHub, only general patterns are searched: keys, mail addresses and paths of a home folder. What the main branch at the remote shows already does not stop a push, because the push does not send it and nobody can take it back. It is listed each time.
- **Commits show a name and a mail address.** The script shows them before the first push and recommends the address that GitHub gives out for this. Commits that were made before keep the old one. If that matters, the public repository starts with a new history, as `prepare-first-release` already plans.
- **What runs when.** While the repository is private, tests cost a part of a small monthly amount, and macOS costs about ten times as much as Linux. So Linux runs for every push, and all three run for each proposed change and once a week. When the repository is public, all three run every time, because that is free. A push and a proposed change have workflows of their own, which share one definition. GitHub looks only at the newest run of each workflow, so one for both could hide the checks on macOS.
- **Steps of others are pinned** to one exact version by the fingerprint of the commit, and get only the right to read. GitHub recommends this.
- **Tests on GitHub use the scripted agent only.** No key of an agent is ever stored there.
- **The main branch is protected by a rule set.** On the free plan this works only in public repositories. Until then, the hook before a push refuses the main branch, and the script says that this is the weaker way. GitHub can also take a rule for a private repository and not follow it, so the script says this for every private repository.
- **Settings are a file, and the script compares.** It reads the present settings, shows the differences and changes nothing without a yes. It uses GitHub's own command `gh` with the owner's sign-in. The search for secrets and private reports are only for public repositories, so the script offers them after the owner made it public. It never does that itself.
- **The front page says what is true today.** Until the first release, its first sentence says that this is a plan or a trial version.

## Risks / Trade-offs

- [The free amount is used up] → The checks stop and are shown as "not run", never as passed. The computer of the developer still runs its own.
- [A private name slips through] → Search before each push, once more before publishing, and look at every picture by eye, because no search reads pictures.
