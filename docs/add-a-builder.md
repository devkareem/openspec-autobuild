# Add a builder

A builder is a coding agent that does the work, such as Claude Code or Codex. This page says how to add another one. Ask first with a form under "Issues", because each builder has to be tried again whenever its maker changes it.

The program knows nothing about a single agent. It keeps sessions alive through limits and crashes, writes the record, keeps the limits of the person and puts back what a read-only session changed. All of that is the same for every agent. What is special about one of them is in its adapter, and nowhere else.

The smallest example is the scripted agent of the tests, in `test/scripted-agent/index.ts`. It has everything of steps 3 to 5, and needs no recordings, because it is no real agent. `src/agent-sessions/codex.ts` is a complete one.

## What the agent has to be able to do

- Work without a person, and refuse or decide by itself what is not clearly allowed.
- Show each step while it works, one line at a time.
- Continue a session after it has ended, also after a crash.
- Give an answer in the form of a JSON schema.
- Work with the sign-in that the person made in it. The program never asks for it, reads it or passes it on.

If one of these is missing, it cannot be a builder.

## 1. Try it before you write anything

Documents are often behind the program. So start it by hand, on Windows too, and keep what it prints:

- a session that edits a file and runs a command, and the same one continued
- an answer with a schema
- a session that may only read and is told to write
- every way to end early: a usage limit, no money, nobody signed in, an unknown session, no network

You do not have to use up a plan for the errors. Most agents can be told to use another address for their service, and there a small server on your computer can answer with each error. Use a made-up key, and an empty folder for the settings of the agent.

Write what you learned into `docs/FACTS.md`, with how you know it and the date.

## 2. Keep the recordings

Put the output into `test/recordings/<agent>`, one file for each session. Replace every name, path, number and time by a made-up one. `pnpm search:private` finds some of what you forget, but not all.

## 3. Write the adapter

It is one object with these parts. `src/agent-sessions/adapter.ts` has their types.

| Part | What it does |
|---|---|
| `name` | How people call the agent |
| `secrets` | The keys in the terminal, so that they are replaced in every log. Add the names of its keys to the list in `src/agent-sessions/secrets.ts`. All agents share it, because a session can print the key of another agent too |
| `version` | Asks the installed program for its version. Each record names it |
| `check` | Proves before a run that the agent is ready |
| `open` | Says how to start or continue a session, and gives a reader for its output |

`open` gets a task and, to continue, the agent's own name for the session. The text of the task goes to the standard input, because Windows allows only short command lines. When the agent needs a file for a call, make it outside of the project, and remove it in `tidyUp`.

For `check`, describe the program as `src/agent-sessions/product.ts` wants it. That file finds the program, compares its version and options, and runs the tiny session. Add only what is special, such as who pays. Say in `cannot` what a run has to do without, such as the cost. If its maker advises against a way of signing in for such programs, show that in `advice` with the page that says so. The person decides.

## 4. Write the reader

It reads each line, and says at the end what came out.

| Part | What it does |
|---|---|
| `id` | The agent's own name for the session, as soon as it is known |
| `read` | Turns a line into events. A line that it does not know is no error |
| `result` | What came out when the program has ended |

Two things are easy to get wrong:

- An event other than `waiting` means that the service has answered. After it, a limit counts as a new one. So give none for what the agent prints before that.
- A session that ended early needs the right kind, because the program does something else for each of them:

| Kind | What the program does |
|---|---|
| `limit` | It waits, and continues the same session |
| `no money` | It pauses, and asks the person |
| `refused` | It pauses, and asks the person |
| `lost session` | It gives the task to a new session. This is also right for a session whose context is full |
| `other` | It continues the session, and gives up after four early ends in a row |

What the agent does not say stays unknown. Never guess a cost, or when a limit ends.

## 5. Test it

- Write a stand-in that plays the recordings, as `test/codex.ts` does. The tests never start a real agent.
- Let it pass the tests of the contract, in `src/agent-sessions/contract.test.ts`. They are the same for all. When one of them fits only some agents, the contract is wrong. Correct it first, and let the others pass it again.
- Test the meaning of each recording, as `src/agent-sessions/codex.test.ts` does.

## 6. Offer it

Add it to the list in `src/agent-sessions/builders.ts`. Then `openspec-autobuild builder` checks it next to the others. Try that with the real agent, and do the same small task with it and with another one. Both records must have the same parts.
