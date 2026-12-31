## Different from the plan

- Task 4.1 is not ticked, because one part of it was never done: the same task with both real agents in one run each. The automatic safety check of the sessions that built this refused it three times. The session that went on with the saved work did not try it a fourth time, because the check also forbids to get the same done in another way. The other parts are done, see "Checked live". See also "Needs the owner".
- The proposal names only `src/agent-sessions/codex` and docs/add-a-builder.md. The contract did not fit everywhere, so it was corrected first. design.md lists each point. All of them only add something, and Claude Code passes the same tests.
- The files are `codex.ts` and `codex-output.ts` and not a folder `codex`, because Claude Code has `claude-code.ts` and `claude-output.ts`.
- The advice from before the start said that "no cost" needs no new code. But the record of a run with Codex said "The agents reported 0.00 dollars so far", which is a number for something that nobody knows. Now it says that the cost is not known, and in `sessions.json` it is `null`.
- The record had no version of an agent. The spec wants one, so an agent now tells it before each start.
- `openspec-autobuild builder --json` gives a list `builders` with a state for each agent, and no longer one `builder`. Nothing used the old form yet.
- docs/FACTS.md had four lines about Codex that were only read. Now it has 21, and most are tested. Two would have misled the adapter: on Windows, Codex uses no sandbox unless its settings name one, and `exec` refuses everything that needs a decision unless an option says who decides.
- Nothing was tried with the real Codex on Linux, because nobody is signed in there. The recorded output is tested on both systems.
- `read-only.random.test.ts` and `read-only.test.ts` changed too, although they belong to `add-agent-sessions`. The random test failed by chance in the checks of this change, with seed 534474344. The program was right and the test was wrong, see "Decisions".

## Decisions

- **Shared cause of the serious problems of both reviews: each adapter decided by itself what the variables of the terminal mean, and knew only its own.** But a session gets all of them. So a session of Codex could write the key of Anthropic into its log, and the other way around. After the first review, both adapters shared one list of names. That was the same mistake in another place: a list has only the names that somebody has thought of, and the second review found a token of Claude Code that was not in it. Claude Code alone has dozens of such names.
- **What the variables mean is now decided in one place for every agent** (`terminal.ts`), and the adapters have no lists for it any more:
  - A secret is known by the end of its name, such as KEY, TOKEN, SECRET, PASSWORD or HEADERS, whichever agent or program it belongs to. A value that is only a switch, such as 1 or true, is none, because otherwise each 1 in a log would be replaced. Secrets of the project in the terminal, such as a password of a database, are replaced now too. What has another name, such as an address with a password in it, still has to be named by the plan.
  - The variables that an agent gives to its own programs go to no session, whichever agent has started this program. That happens where every session starts, so an adapter cannot forget it.
  - The words of a failed check are cleaned where every check ends. Before, two of its messages showed the words of an agent as they were.
- The other way was to keep the keys of other agents from a session. But a project can need them for its own tests.
- **A full context counts as a session that cannot be continued**, for Codex and for Claude Code. Before, the same full session was continued until the step failed. The spec of the sessions wants a new one then. It needed no new code, only the words of the two agents. The full session is still continued once, because an agent can sometimes make room by itself. A task that is too long for every session still fails after four of them, and a test shows that.
- **`builder` shows each agent as soon as it is known**, so the order can change, and one that hangs keeps nobody from seeing the other one. Everything goes to the normal output now, also when none is ready, because nobody can know that before the last one has answered. Before, that case went to the error output. The exit code says it as before.
- **The check says that a session that may only read can still change files.** That is so on every system: the documents of Codex say that its reviewing model also decides about commands that ask to leave the sandbox. What such a session changes outside of the project stays, and the text says so.
- `--cd` gets the full path, because Codex is started in that folder too and looks from there. The stand-in now does the same as the real one, and every agent has to pass a test with a path that is not a full one.
- **Shared cause, looked for after the change was put aside.** Only the open task 4.1 had stopped it, and this was before the first review, so there were no problems of reviews to compare. I read the reader of the output against the code of Codex 0.180.0 instead, and found one fault of the kind that was asked for: two parts disagreed about who decides if a turn is over. Codex reports an `error` also for a trouble that passes, and only `turn.completed` or `turn.failed` says how the turn ended. The reader kept both, and an earlier error won. So a finished session could count as failed, and the run would have done the work again. With 0.180.0 this cannot happen, because every error that passes begins with "Reconnecting...", which the reader knows. One other word in a later version would have been enough.
- For this, two values became one: how the turn ended, where the last word of Codex counts. `codex-output.random.test.ts` plays the lines of all recordings in random order, and then one known end. The result has to be the one of that end alone. Without an end, it is never done.
- **Another model of OpenAI decides what is allowed** (`--approvals-reviewer auto-review`). That is the same idea as the auto mode of Claude Code. With `approval_policy=never`, Codex on Windows refuses every command, also one that only reads, and still ends as if all was well. So a review would have looked at nothing and passed.
- **The sandbox stays as the person has set it.** The new one of Windows works well, but Codex calls the setting unfinished, and the protection levels belong to `add-safe-workspace` and `add-codex-builder`. What they need is in docs/FACTS.md.
- A session that may only read gets the sandbox `read-only`. Where Codex has no sandbox, a command can still write when the task asks for it, as with Claude Code. The comparison afterward puts it back.
- The oldest version is 0.180.0, because the option for the decision is new in it. I tried 0.179.0, and it does not have it.
- `--skip-git-repo-check` is always given. The check before use runs in any folder, and what protects a project is the matter of the program.
- `--cd` is always given, because a continued session otherwise stays in the folder that it began in.
- A schema gets the form that the service wants: each object allows no other parts and names all of its own as required. An answer of this form also fits the schema as it was. The contract says that a part may be null when there can be nothing to say, because Codex fills in all of them.
- Codex says only in words why it stopped. The adapter looks for the words that are in its code, and most of them are recorded. A limit counts before money, because its text names credits too.
- "Reconnecting... 1/5" counts as waiting that is over at once, so silence is still noticed. Without a network, Codex waits without an end by itself. Then the longest wait of 26 hours counts, as for every agent.
- When Codex stops a session because its own reviewer refused too much, there is no reason in the output, as its code shows. The run then shows the last warning too.
- The check before use asks both agents at the same time. The command ends with code 0 when one of them is ready, and with 1 when none is.
- The advice of OpenAI is shown only when the ChatGPT login pays, and with the page that says it. `codex login status` tells how somebody is signed in. The program never shows its output, because that can have a part of a key.
- What finds a program, compares its version and runs the tiny session moved from `claude-code.ts` to `product.ts`, so that both agents use the same code. When an agent is not installed, that is said first now, also with `--pays key`.
- The version in the record is the one that worked on the session last.
- A test compares docs/add-a-builder.md with the parts of the scripted agent, so that the page stays true.
- **The random test that failed by chance** has its own model of what Git ignores, and in it a link was never a folder. That is so on Linux. For Git on Windows, a junction is a folder, so a rule `ignored/` ignores a new link with this name. The program asks Git, leaves the link where it is, and names it as something that stays. It fails only when a project has nothing named `ignored` before and a session makes a link with exactly this name, so it was seldom. The model now knows this for Windows only. In return, the test also checks that an ignored link still leads to the same place afterward. A new test without random data shows the case on both systems, also for a link to nothing.

## Checked live

- Tried the real Codex 0.180.0 on Windows by hand, with the owner's sign-in and in new temporary folders, with 14 tiny tasks: remember a word and answer in a form later, make a file, run a command, continue both, wait for a command of 50 seconds, and four commands with four kinds of protection. Five of these sessions are recordings now, and I read them for private things.
- Let the real Codex, with a made-up key and an empty folder for its settings, get 17 kinds of errors and a refused connection from a small server on this computer. These are recordings too.
- Told a real session that may only read to write a file through a command. It did. Told another one that it may change nothing and should change a heading. It did not try. With the new sandbox of Windows, the same command was refused by the system. That the program puts such a file back is tested with the recorded output, and was not run with the real Codex.
- Ran `builder` with both real agents, in a folder with a space and an accent: both ready after 15 seconds, with the advice about the ChatGPT login and what Codex cannot do.
- Ran `builder` with nothing installed, with nobody signed in, with the real Codex 0.179.0, with only a key that Codex does not take, and with a usage limit from the small server as JSON. Each gave one sentence and the next step.
- A run with the real Codex program and the small server: our program ended without a word while the service did not answer. The next start stopped what was left, and the same session finished. In another run, the service first said that the limit was reached. The run waited a minute, and the same session finished. Both records name Codex 0.180.0 and no cost.
- That also showed that Codex gets its list of plugins with Git in the background and leaves these programs behind. The run stops them and names them, so the record of a session with Codex can have a line about `git.exe` that no task has caused. That is true and a little confusing.
- Broke ten places on purpose, each in a copy that was thrown away. The tests noticed all ten.
- For the random test that failed: asked the real Git what it ignores, with six kinds of links, on Windows and Linux. Repeated seed 534474344: it failed before and passes now. Played a sharper round on Windows in a copy that was thrown away, with almost only links under ignored names: the old model failed in all three parts, and the new one passed 90 lives. Then ordinary rounds: 54 lives on Windows, and 180 and 450 on Linux. A round of 900 on Linux did not end within the ten minutes that a test may take, because that is too many for it.
- After the reader was changed, ran `builder` once more with both real agents, in a folder with a space, an accent, Chinese letters, `&` and `%` in its name: both ready after 11 seconds, and nothing was left in the folder. Played 600,000 random orders of recorded lines. Broke five places of the reader on purpose, each in a copy: the tests noticed all five.
- Ran the 27 test files of the sessions, of the command line and in `test` on Linux, in two parts at the same time: 453 tests passed. 6 were skipped, because they are only for Windows. None of these came with this change.
- After the first review, with the stand-ins and the compiled program: ran `builder` and read all of its text. A test starts it with a `codex` that does not answer until Claude Code was shown, so it can only end when nobody waits for the other one. Ran the script for the owner below as it stands there, once with two agents that do the task, and once with a Codex whose key is refused. It then named the reason and the folder of the record. Broke eight of the repaired places on purpose, each in a copy: the tests noticed all eight. The real agents were not started again.
- After the second review: a random test gives random terminals to whole runs with the stand-in of each agent, which print any of the variables at any time, also in errors and in the check. No secret may be in any file of the run, in its result, in its steps or in a message. Everything else has to be there, and no variable of an outer session may arrive. It failed at once before the repair, and passed 25 lives for each agent after it. Broke six of the repaired places on purpose, each in a copy: the tests noticed all six. The names that the test knows stand in the installed Claude Code 2.1.358 and Codex 0.180.0. I read only names, and no value.
- Compared the result with every scenario of the spec, for task 4.1:

| Scenario | Shown by a test | With the real Codex |
|---|---|---|
| The same task with both | Yes, with recorded output: both records have the same parts, with agent and version | **No.** Only `builder` ran with both real agents, and it writes no record |
| Going on after a crash | Yes: after a crash, after a restart, and when the session is not known any more | The program, with a small server and a made-up key: after our program had ended without a word |
| A usage limit of Codex | Yes: six limits in a row, and the same session finishes | The program, with a small server and a made-up key: one limit |
| Something is not reported | Yes: "cost not known", and no number | Yes, in both runs with the small server |
| Only one is installed | Yes, for each of the two | Yes, with only Codex in PATH and nobody signed in, and with none of them |
| Codex with a ChatGPT login | Yes, and not for any other login or a key | Yes, with the owner's sign-in |

## Needs the owner

- **Task 4.1: the same tiny task with both real agents.** The safety check refused to let a session start whole runs with real agents: once for a task that edits a file, once for one that only reads, and once for a question that needs no tool at all. So either do it yourself, or allow it for a session with a permission rule. It takes about a minute and a little of both plans, and it can be done at any time before `add-codex-builder`. Save this as `same-task.mjs` in the folder of the repository, run `pnpm build` and then `node same-task.mjs`, and delete the file again:

  ```js
  import { cpSync, existsSync, mkdtempSync, readFileSync } from 'node:fs';
  import { tmpdir } from 'node:os';
  import { join } from 'node:path';
  import { claudeCode, codex, Run, stateAsText } from './dist/agent-sessions/index.js';

  // The names of all parts, without the programs that an agent left behind. Only some sessions have those.
  const partsOf = (value, at = '') =>
    Object.entries(value && typeof value === 'object' ? value : {})
      .filter(([key]) => key !== 'left')
      .flatMap(([key, inner]) => [at + key, ...partsOf(inner, `${at}${key}.`)]);

  const place = mkdtempSync(join(tmpdir(), 'same-task-'));
  const prompt = 'Create the file hello.txt with only the word hello in it.';
  const records = [];
  for (const agent of [claudeCode(), codex()]) {
    const [project, folder] = ['project', 'run'].map((name) => join(place, agent.name, name));
    cpSync('test/samples/three-changes', project, { recursive: true });
    const onState = (state) => console.log(`[${agent.name}] ${stateAsText(state)}`);
    const run = new Run({ agent, folder, onState });
    const result = await run.step({ purpose: 'say hello', prompt, folder: project });
    console.log(`\n${readFileSync(join(folder, 'sessions.txt'), 'utf8')}`);
    const file = join(project, 'hello.txt');
    const isRight = existsSync(file) && readFileSync(file, 'utf8').trim() === 'hello';
    if (result.outcome === 'done' && isRight) records.push(partsOf(run.record).join(' '));
    else console.log(`${agent.name} did not do the task (${result.outcome}). See ${folder}\n`);
  }
  if (records.length < 2) console.log('There are no two records to compare.');
  else if (records[0] === records[1]) console.log('Both records have the same parts.');
  else console.log(`The records have different parts:\n${records.join('\n')}`);
  ```

  When both are done, each record names its agent and version, and the last line says that the parts are the same, task 4.1 can be ticked. When an agent does not do the task, the script says why. This script was tried with the two stand-ins of the tests, and not with the real agents.
