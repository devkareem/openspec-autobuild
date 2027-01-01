# The plan file

`openspec-autobuild plan` writes the plan of your project into `openspec/autobuild.yaml`. It says what is built, in which order and why, how the work is proven, and where a run stops. The file belongs to you. It is part of your project, so you can read it, change it and share it.

So far, the program makes the order, checks the file and takes your approval. The parts that build, check and review come later, and will use the other fields. They are here from the start, so that a plan which you write now stays valid.

## How you use it

1. Start `openspec-autobuild plan`. A session of your coding agent reads all unfinished changes and says which ones need each other. The program adds what follows from the specs, sorts them, writes the file and shows the plan.
2. Change in the file what you want, and start `openspec-autobuild plan` again. It checks the file and shows the plan as it is now. This costs nothing, because a session is only asked when a change is new. When something goes wrong after a session, its answer is kept, and the next start uses it.
3. When you agree, start `openspec-autobuild approve <code>` with the code that `plan` has shown.

Nothing is built without an approval. It holds for the plan and the changes in it exactly as they were. When a file of them is different later, the program names it and asks for a new approval. Hidden files do not count, because editors and macOS leave them there. The approval and the records of the sessions are in your home folder under `.openspec-autobuild`, and not in the project.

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
  - name: lint
    command: npm run lint
    minutes: 5
    seconds: 12
  - name: tests
    command: npm test
    minutes: 20
    beside: [lint]
  - name: database
    command: npm run db:reset && npm run db:test
    minutes: 15
    erases_data: true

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
values: [DATABASE_URL]
secrets: [DATABASE_URL]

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
| `leave_out` | With `true`, the change is not built, and neither are those that need it |
| `not_ready` | What cannot be built now, and why. The program writes this anew each time, so do not change it. These changes keep their place in `order` |
| `checks` | The commands that prove the work, such as your tests. Until the program finds them by itself, you write them here |
| `name` | How the check is called in the plan and in reports |
| `command` | What is started in the folder of the project |
| `minutes` | How long the check may take at most |
| `seconds` | How long it took when it was tried. Without this, nobody has tried it |
| `erases_data` | With `true`, the command erases data, such as a local database. The plan shows that in capital letters |
| `beside` | The checks that can run at the same time as this one |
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
| `secrets` | Names of variables whose values are never shown or written down |
| `answers` | What you have decided, so that no session has to guess |
| `question` | What was open |
| `answer` | Your decision |

Never write a password or a key into this file. It is part of your project, and others can read it.

## What a run gets from you

A run works in a copy of your project that is made from your last commit. So it has nothing that is not committed, and nothing that Git ignores. `openspec-autobuild plan` lists the ignored files and the variables of your terminal that are left out. When your project needs one of them, write its name under `files` or `values`. Approving the plan is your yes to each name in it, and nothing else is passed on. When you take a file out again and the copy has it already, `openspec-autobuild copy` says where it is, and you delete it there yourself, because a session can have changed it.

Two kinds of variables are always there, because nothing could start without them: those that the system itself sets, such as `PATH`, `HOME` and `TEMP`, and those of the coding agents, whose names begin with `ANTHROPIC_`, `CLAUDE_` or `CODEX_`.

## What stays when the plan is made again

- **Everything that you wrote.** The program only adds lines, and never writes one of yours anew. The only lines that it takes out are its own, in `not_ready`.
- **Your order.** What is there keeps its place. A new change comes last, or before the first one that needs it. Only when the specs say that a change needs a later one, it moves behind that one, and the program says so.
- **Your needs and reasons.** When you take a need out, a session does not bring it back. Only what follows from the specs comes back: a change that modifies, removes or renames what another one adds has to come after it. If the specs do not say so any more, take the need out yourself.
- **What is finished.** It stays in the file and matters no more. You can take it out when you like.

A change that is not finished and that you take out of `order` is new for the next plan, so it comes back. Use `leave_out: true` instead. To begin from the start, delete the file.

## When something is wrong

The program names the line and what to do. A misspelled name gets the closest one that exists. For that, each change has to begin on a line of its own, as in the example, and the file has to be saved as UTF-8. Two cases are left to you, because only you can decide them:

- **Two changes need each other.** The program shows both reasons. Take the wrong one out of the file.
- **A change stands before one that it needs.** Move it, or take the need out. This can also come from a session, when it says that one of your changes needs a new one that has to come later.
