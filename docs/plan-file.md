# The plan file

`openspec-autobuild plan` writes the plan of your project into `openspec/autobuild.yaml`. It says what is built, in which order and why, how the work is proven, and where a run stops. The file belongs to you. It is part of your project, so you can read it, change it and share it.

So far, the program makes the order, finds and tries the checks, reads the file and takes your approval. The parts that build and review come later, and will use the other fields. They are here from the start, so that a plan which you write now stays valid.

## How you use it

1. Start `openspec-autobuild plan`. A session of your coding agent reads all unfinished changes and says which ones need each other. The program adds what follows from the specs, sorts them, writes the file and shows the plan. Another session finds the commands that check your project, and the program tries each of them once. See below.
2. Change in the file what you want, and answer the questions about the checks. Then start `openspec-autobuild plan` again. It reads the file and shows the plan as it is now. A session is only asked when a change, a command or your code is new. So this costs nothing until you commit something that is not only in `openspec`. When something goes wrong after a session, its answer is kept, and the next start uses it.
3. When you agree, start `openspec-autobuild approve <code>` with the code that `plan` has shown.

Nothing is built without an approval. It holds for the plan and the changes in it exactly as they were. When a file of them is different later, the program names it and asks for a new approval. Hidden files do not count, because editors and macOS leave them there. Before a run has its copy, a new commit also needs a new approval, and so does another value in a file or a variable that the plan passes on, because the checks were tried with the old ones. A run that has its copy goes on with the commit that it began with. The approval and the records of the sessions are in your home folder under `.openspec-autobuild`, and not in the project.

## An example

```yaml
version: 1
builder: Claude Code

order:
  - change: add-weekly-plan
  # I want to see this one early.
  - change: add-grocery-list
    needs:
      add-weekly-plan: It takes the meals of the week from there.
  - change: add-maps
  - change: add-shop-route
    needs:
      add-grocery-list: It sorts this list by the way through the shop.
      add-maps: It draws the way on this map.
  - change: add-party-mode
    leave_out: true

not_ready:
  add-maps: The file tasks.md is missing.
  add-shop-route: It waits for add-maps.

checks:
  - name: install
    command: npm ci
    from: package-lock.json
    proves: The packages can be installed.
    prepares: true
    minutes: 30
    seconds: 31
  - name: lint
    command: npm run lint
    from: package.json
    proves: The code follows the rules of the linter.
    minutes: 5
    beside: [tests]
    seconds: 12
  - name: tests
    command: npm test
    from: package.json
    proves: The rules for meals and lists work.
    tests: true
    minutes: 20
    seconds: 40
    failed: It ended with code 1.
    repair_first: true
  - name: database
    command: npm run db:reset && npm run db:test
    from: .github/workflows/ci.yml
    proves: The app works with a real database.
    tests: true
    minutes: 15
    erases_data: The local database shop on port 5432, which DATABASE_URL names.
    may_erase: yes-3f9a1c
    seconds: 95
  - name: browser
    command: npm run test:browser
    minutes: 60
    try: false
  - name: old tests
    command: npm run test:old
    minutes: 60
    leave_out: true

limits:
  hours: 72
  dollars: 100
  silent_minutes: 50
  check_rounds: 5
  reviews: 8
  step_back_from: 3
  new_session_after: 5

protection: rules
files: [.env.local]
values: [DATABASE_URL, CUSTOMER]
secrets: [CUSTOMER]

answers:
  - question: Which currency do prices have?
    answer: Euro
```

## The fields

Only `version` and `builder` have to be there.

| Field | What it means |
|---|---|
| `version` | The form of this file. It is 1 |
| `builder` | The coding agent that does the work: `Claude Code` or `Codex` |
| `order` | The changes, built from top to bottom. Each one has to come after those that it needs |
| `change` | The name of a change, as its folder in `openspec/changes` |
| `needs` | The changes that have to be finished before, each with the reason in one sentence |
| `leave_out` | At a change, `true` means that it is not built, and neither are those that need it. At a check, `true` means that it is never run |
| `not_ready` | What cannot be built now, and why. The program writes this anew each time, so do not change it. These changes keep their place in `order` |
| `checks` | The commands that prove the work, such as your tests. Without this field, the program finds them. `checks: []` says that there are none |
| `name` | How the check is called in the plan and in reports |
| `command` | What is started in the folder of the project, by cmd on Windows and by sh elsewhere. It is one line, and has to end by itself |
| `from` | The file in which the command was found |
| `proves` | What is true when the check passes, in one sentence. Without the check, nobody knows it |
| `tests` | With `true`, the command runs tests. When no check has this, the plan says that nothing can be proven by tests |
| `prepares` | With `true`, the other checks need it in a fresh copy, such as installed packages. It runs before them |
| `minutes` | How long the check may take at most. Then it is stopped, with every program that it has started. Containers go on, because they belong to Docker. The program names those that are new |
| `beside` | The checks that can run at the same time as this one |
| `erases_data` | The data that the command erases, resets or replaces. `true` says it without a name. The plan shows that in capital letters |
| `may_erase` | Your answer: the code from the question allows it, now and in every run. `false` is the same as `leave_out: true` |
| `seconds` | How long it took when it was tried on this computer. The program writes this |
| `failed` | Why it did not pass then. The program writes this too |
| `repair_first` | Your answer to a check that fails already: with `true`, the run repairs that before the first change |
| `try` | With `false`, the check is not tried before the run, such as because it takes too long. The plan shows that too. When it prepares the others, they can fail without it |
| `limits` | Where a run stops. What is not there has no limit |
| `hours` | How long a run may work and wait in total |
| `dollars` | What the agents may report as their cost in total. That is an estimate and not a bill, and Codex does not report it |
| `silent_minutes` | How long a session may show no sign of life |
| `check_rounds` | How often failed checks go back to the agent |
| `reviews` | How many reviews a change gets at most |
| `step_back_from` | From this review on, the agent first looks for what the problems have in common |
| `new_session_after` | After so many reviews with serious problems, a new session takes over |
| `protection` | `sandbox` locks the commands of the agent in. `rules` only forbids some of them |
| `files` | Files that Git ignores and that a run gets a copy of, by their path in the project. Name each file, and no folder |
| `values` | Names of variables that a run gets. Write only the name, and never the value |
| `secrets` | Names of variables whose values are always hidden, also when they are short or your code has them too. All else that the checks get from you is hidden without this, unless your code has it. See below |
| `answers` | What you have decided, so that no session has to guess |
| `question` | What was open |
| `answer` | Your decision |

Never write a password or a key into this file. It is part of your project, and others can read it.

## The checks of your project

When the file has no `checks`, a session of your coding agent reads a copy of your last commit and says which commands check the project. It looks into the scripts of packages, make targets, the files of continuous integration, and documents such as CLAUDE.md or AGENTS.md. It starts none of them. What it says is only a proposal, so the program then tries each command once: in a fresh copy of your last commit, with the files and values that the plan names, and one after another. Afterward, the copy is thrown away. If the program or the computer ends before that, the next `plan` removes it, and so does `openspec-autobuild clean`. Your own files are never touched. To stop, press Ctrl+C. What was tried by then is kept.

What was found out counts only for your project as it was then, because a command can start anything in it. After a commit, the next `plan` lets a session look at the commands again and tries all of them again, and the plan needs a new approval. When only something in `openspec` is different, no session is asked. When only the plan is, nothing is done. The checks are also tried again when a file or a value that they get is another one.

You can also write checks yourself, or change the command of one. Then a session looks at the new command, and it is tried too. To let the program look for all of them again, take `checks` with everything below it out of the file.

A plan can be approved only when nothing is open about its checks. There are two questions that only you can answer:

- **A check already fails,** before anything was built. You see the end of what it printed, and where all of it is. What it got from you is hidden in both, as the next section says. Repair it, commit that, and start `plan` again. Or write `repair_first: true` or `leave_out: true` at it. If you repair it yourself later, take `repair_first` out, and it is tried again.
- **A command erases data.** It is never run before you have said yes. You are told which data that is, and where its address leads if `files` or `values` names the variable that has it, and `secrets` does not. When several files have this variable, you see each of them, because only the command knows which one it reads. If that is fine, write the line from the question at it, such as `may_erase: yes-3f9a1c`. Otherwise write `leave_out: true`. This code is a yes to exactly what the question says, on this computer. When the command, what it erases, or any file or value that it gets is another one later, the code is another one too, and you are asked again. So a plan from somebody else never brings their yes along.

Two things find out what erases data: the session, and a list of words that such commands have, such as `reset`, `drop`, `prune` or `down -v`. The list can be wrong, such as at `--reset-cache`. Then say yes. But nothing takes such a mark away, and nobody can promise that every one is found. So look at the commands yourself before you approve them.

The copy protects your files and not what is outside of them, such as a database on this computer. A container that a check has started goes on when the check fails before it stops it. After each check, the program names the containers that are new, and stops none of them, because one can also be yours. If the next try finds its port in use, stop it yourself. What you leave out is named in the plan, with what nobody will know without it. If no command tests the project, the plan says so, and proposes a way to test as the first step.

## What is hidden in the output of a check

A check can print what it got from you, such as its settings when a database does not answer. So on the screen, in the log and in the JSON, the program hides **everything from the files that `files` names and from the variables that `values` names, unless your last commit has it too.** It does not matter what it looks like, which name it has or where it stands. Everybody who has your code can read what is in the commit, so that stays readable. Otherwise you could not understand a failure.

In its place, you read where it is from, such as `[secret in .env, line 3]`, so you can look it up. That also happens to harmless things, such as the number of a port that only your settings have. If you want to read them, commit an example of your settings without the secrets in it, such as `.env.example`.

This has limits:

- **Fewer than four signs** are not hidden, such as a PIN with three.
- **What your code has too** is not hidden, such as the password `test`. That counts for whole words: `pass` is hidden, also when the commit has `password`.
- **A piece of a word** is hidden when a program has cut it, such as `MadeUp1Ma…`, or has lost a letter like `ü` in an older encoding. But fewer than four signs of it can stay there too, and more when a letter or a number follows right behind the cut.
- **A secret in another form** is not recognized, such as in base64, in hex or in capital letters. Only the forms of JSON, XML and addresses are, and the code of a name with a password behind `Basic`.
- **A file that is larger than 256 KB or no text** is not looked at, such as the copy of a database, and neither is what goes beyond 1 MB of all files together. The program names these files before it tries the checks.

For the first two, write the name of the variable under `secrets`. Its value is then hidden as well, as a whole and line by line, and also in the question about erasing data. A piece of it is hidden like everything else. Apart from these values, that question shows on which computer a database is and how it is called, because nobody could decide without that.

The program looks for such a name in your terminal and in every file under `files`. But a file can have any form, and then nobody can tell for certain what the value is. So the plan puts each name into one of three lists:

- **Never shown.** In every place where the name stands, its value is certain. That is so for `PIN=123` without spaces, for `PIN = "123"` in quotes, and in JSON and YAML. A note can stand behind it. In a note such as `# The PIN of the till`, the name is only a word.
- **Look there yourself.** At least one place has another form, and the plan names its file and line. What stands right behind the name is hidden there too, but the value can be something else. In `PIN=${BASE}`, it stands behind `BASE`, so write that name under `secrets` as well. In `PIN=${PIN:-123}` and in `<add key="PIN" value="123"/>`, the program does not find it at all. Write such a value as `PIN="123"` if you can.
- **Not found.** The name stands nowhere, or has no value.

Without quotes, nobody knows where a value ends either. So its first piece is hidden, up to a space or a sign such as `;`, and also what follows it, for as long as the output has the same. Of `OWNER=The Shop`, the word `The` is then hidden everywhere. In quotes, only the whole value is.

## What a run gets from you

A run works in a copy of your project that is made from your last commit. So it has nothing that is not committed, and nothing that Git ignores. `openspec-autobuild plan` lists the ignored files and the variables of your terminal that are left out. When your project needs one of them, write its name under `files` or `values`. When you write it there yourself, the checks get it as soon as they are tried. They do not get the variables of the coding agents, unless you name them. Approving the plan is your yes to each name in it, and nothing else is passed on. When you take a file out again and the copy has it already, `openspec-autobuild copy` says where it is, and you delete it there yourself, because a session can have changed it.

Two kinds of variables are always there, because nothing could start without them: those that the system itself sets, such as `PATH`, `HOME` and `TEMP`, and those of the coding agents, whose names begin with `ANTHROPIC_`, `CLAUDE_` or `CODEX_`.

## What stays when the plan is made again

- **Everything that you wrote.** The program only adds lines, and never writes one of yours anew. The only lines that it takes out or changes are its own: those in `not_ready`, and `seconds` and `failed` at a check.
- **Your order.** What is there keeps its place. A new change comes last, or before the first one that needs it. Only when the specs say that a change needs a later one, it moves behind that one, and the program says so.
- **Your needs and reasons.** When you take a need out, a session does not bring it back. Only what follows from the specs comes back: a change that modifies, removes or renames what another one adds has to come after it. If the specs do not say so any more, take the need out yourself.
- **What is finished.** It stays in the file and matters no more. You can take it out when you like.

A change that is not finished and that you take out of `order` is new for the next plan, so it comes back. Use `leave_out: true` instead. To begin from the start, delete the file.

## When something is wrong

The program names the line and what to do. A misspelled name gets the closest one that exists. For that, each change has to begin on a line of its own, as in the example, and the file has to be saved as UTF-8. Two cases are left to you, because only you can decide them:

- **Two changes need each other.** The program shows both reasons. Take the wrong one out of the file.
- **A change stands before one that it needs.** Move it, or take the need out. This can also come from a session, when it says that one of your changes needs a new one that has to come later.
