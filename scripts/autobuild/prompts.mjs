import { join } from 'node:path';
import { HOME, limits, notes as fixed } from './config.mjs';
import { readOr } from './report.mjs';

/** What the owner answered about this change before the start. The script writes it. */
export const ANSWERS = join(HOME, 'answers.md');

const notes = (change) => {
  const text = [fixed[change], readOr(ANSWERS).trim()].filter(Boolean).join('\n');
  return text ? `About this change:\n${text}\n\n` : '';
};

const limitsOfThisRun = `Boundaries of this run:
- Nobody is at the computer, so do not ask questions. When something is open, take the recommended or simplest option that fits the specs and docs/PRODUCT.md, in that order, and write it down under Decisions.
- Work only in this repository and in new folders inside the system's temporary folder. Do not push, publish, deploy, open accounts, spend money, or send anything to outside services. Reading documentation online is fine.
- Do not change the specs or the proposal of the change, the wording of its tasks, other changes, openspec/config.yaml, docs/PRODUCT.md, docs/LESSONS.md, .claude, .agents or scripts/autobuild. The script checks this. You may correct design.md, docs/FACTS.md, README.md and CLAUDE.md when reality differs. Say so.
- This repository will become public. Never write the name of a private project, a person, an account or a path of this computer into a file, also not in an example, a test or a recording. The script searches for them. Use made-up names and addresses of example.com.
- Another unattended build and several Docker projects of the owner are running on this computer. Do not touch their programs, ports, containers or folders. They also make the computer slow at times, so a test must not depend on speed.
- Stop only programs that you started. Prefer programs that end by themselves. Otherwise look up the Windows process id and use "node scripts/autobuild/end.mjs <id>", which checks that the program is yours. "kill", "timeout", "taskkill" and "Stop-Process" are blocked, because they can end programs that are not yours. For a limit, use the "timeout" setting of the tool or the one of the program. Never stop programs by name or by port, also not from code or tests that you write.
- For Linux, use "pnpm autobuild:linux", or "pnpm autobuild:linux <command>". It runs on a copy of the project in its own container and removes it. Do not start or stop Docker, and do not touch other containers.
- The Git data of this repository is shared with the owner's own folder. Do not commit, stash, switch branches or change Git settings here. The script commits when all checks pass. Tests that need a repository create their own in the temporary folder.
- Other changes in openspec/changes may be built at this moment, each in a folder of its own. Build nothing that belongs to one of them. Where several changes need the same file, such as docs/FACTS.md, package.json or the list of commands, add only what you need and leave the rest as it is, so that both can be brought together.`;

/** Most of the time of the first build went into tests that somebody else ran again right after. */
const quick = `How to save time without checking less:
- The script runs everything right after you, here and on Linux: install, format, specs, lint, types and all tests. So do not run "pnpm check" as a whole, on neither system. Run "pnpm lint", "pnpm types" and the test files of what you changed, and at the end those files once on Linux too: "pnpm autobuild:linux pnpm exec vitest run <files>".
- No command should take longer than five minutes. Split it, and run parts that do not depend on each other at the same time. Run a slow one in the background, and go on with other work until it ends.
- Breaking the code on purpose shows if a test notices it. Do that only for what a scenario promises or what you just repaired: ten places at most, each with only its own test file, all in one run.
- The tests of one change together should need about a minute on a quiet computer. A test with random steps plays for some seconds in "pnpm check". Play a long round of up to five minutes once, by hand.`;

const evidence = (
  change,
) => `Keep openspec/changes/${change}/evidence.md up to date with these headings:
## Different from the plan
What you built differently from design.md, a spec or a document, one line each, with the reason. Leave it empty when there is nothing.
## Decisions
What you chose where the documents left room, one line each, with the reason.
## Checked live
What you did with the running program, with which input, and what you saw.
## Needs the owner
Only what truly needs a person, an account or money, or what was refused to you, each thing once, with when it can be done. Leave it empty when there is nothing. When a whole task depends on it, do everything else of that task, leave it open in tasks.md, and begin its line here with its number, such as "Task 4.1:", then what the owner has to do and how to see that it worked. The change is reviewed without it and then waits for the owner. A task that is only hard, slow or unclear is yours.`;

const finished = (
  change,
) => `- Every task in tasks.md is really done and ticked, except one that stands under "Needs the owner" in evidence.md. Points under "Workflow follow-up" are for the owner and not for you.
- Every scenario in its specs works and has a test that fails when the behavior breaks. "pnpm autobuild:scenarios ${change}" finds none missing: one test file holds the names of the requirement and of the scenario, for example as describe and it.
- "pnpm install --frozen-lockfile", "pnpm format:check", "pnpm specs" and "pnpm check" pass here, and "pnpm check" passes on Linux. The script runs all of them after you.
- No test is skipped, repeats itself after a failure or passes only sometimes. A test with random data prints what is needed to repeat a failed try.
- You ran the finished feature for real, not only its tests, also with awkward input, and looked at the result.`;

export const implement = (
  change,
) => `Build the OpenSpec change "${change}" of this repository completely, with the openspec-apply-change skill.

Start with CLAUDE.md, docs/PRODUCT.md, docs/LESSONS.md, docs/FACTS.md, openspec/config.yaml, every file of the change, and the finished code that it builds on. Follow the patterns that are already there.

${notes(change)}The change is finished when all of this is true. The script checks it after you, and another session then tries to prove you wrong:
${finished(change)}

Build the simplest thing that meets the specs. A case that no scenario names and that nobody meets on an ordinary day needs a clear message, and not a mechanism of its own. Doing something in a copy that is thrown away is better than undoing it afterward.

${quick}

${evidence(change)}

${limitsOfThisRun}

Finish with a short summary of what works now and anything that is not perfect.`;

export const fixChecks = (
  change,
  report,
) => `The script ran its checks on "${change}" and these did not pass:

${report}

Find the cause and fix it. Do not weaken a test or a check to get past it. Run what failed yourself before you finish, and keep evidence.md up to date.

${quick}

${notes(change)}${limitsOfThisRun}`;

const stepBack = `
Reviews keep finding serious problems in this change, so fixing them one by one is not enough. Before you change anything:
1. Name what the problems of all reviews have in common. Usually one part has too many states, or two parts disagree about who decides.
2. Make that part simpler, so that this kind of problem cannot happen, also where nobody has looked yet. Taking code away is better than adding another special case. When the specs leave room, choose the behavior with the fewest states.
3. Test that part as a whole and not only the reported steps. Where things happen at the same time or in any order, write a test that plays random sequences of steps against a simple model, and checks what must always be true.
Write the shared cause and what you changed under Decisions in evidence.md.
`;

const howToFix = `Fix every problem marked "must". Before each repair, look for a simpler way in which the problem cannot happen, because every new mechanism brings new mistakes. Fix one marked "should" when the repair is small and makes nothing more complicated. Leave the others: the owner gets them as a list. For each problem that you fix, first write or correct a test that shows it. If you are sure that a problem is wrong, prove it with a test and explain it in evidence.md under Decisions.`;

export const fixProblems = (
  change,
  problems,
  again = false,
) => `Other sessions reviewed "${change}" and used the running program. They found these problems. Several looked at the same time, so two of them can describe the same one:

${problems}
${again ? stepBack : ''}
${howToFix}

${quick}

${notes(change)}${limitsOfThisRun}`;

const work = (base) => `everything that "git diff ${base}" shows`;

const newcomer = (base) =>
  `Its work is in the repository: ${work(base)}. You did not write it, so read CLAUDE.md, docs/PRODUCT.md, docs/LESSONS.md, the files of the change with its evidence.md, and the code first.`;

/** A new session goes on after many reviews, because the one that built the change kept missing something. */
export const takeOver = (
  change,
  problems,
  solved,
  base,
) => `You take over the OpenSpec change "${change}". ${limits.newSessionAfter} reviews of it found serious problems, so somebody with fresh eyes goes on. ${newcomer(base)}

These problems are open:

${problems}

These were found by earlier reviews and worked on:

${solved || '- None'}
${stepBack}
${howToFix}

${quick}

${notes(change)}The change is finished when all of this is true. Another session then tries to prove you wrong:
${finished(change)}

${evidence(change)}

${limitsOfThisRun}`;

/** The second try of a change that got stuck. Its work is back in the repository. */
export const goOnWithStuck = (
  change,
  { why, problems, conflicts, base },
) => `The OpenSpec change "${change}" was put aside, because it was not finished within the limits. ${newcomer(base)}
${
  conflicts?.length
    ? `\nSince then, other changes were finished, and Git could not bring both together in these files:\n${conflicts.map((f) => `- ${f}`).join('\n')}\nDo that first, so that both sides keep working. Do not commit or cancel the merge. The script finishes it.\n`
    : ''
}
Why it was put aside:

${why}
${problems ? `\nWhat reviews found and nobody has confirmed as fixed:\n\n${problems}\n` : ''}${stepBack}
Repair every failed check. ${howToFix}

${quick}

${notes(change)}The change is finished when all of this is true. Another session then tries to prove you wrong:
${finished(change)}

${evidence(change)}

${limitsOfThisRun}`;

/** Another change was finished first, and both changed the same places. */
export const bringTogether = (
  change,
  files,
  base,
) => `While you built "${change}", another change was finished. Git could not bring both together in these files:
${files.map((f) => `- ${f}`).join('\n')}

Bring them together so that both changes keep doing everything that their specs promise. The other side is finished and reviewed, so read what it did before you decide: "git log -5 --stat ${base}", and its specs in openspec/specs. When both solved the same thing in two ways, keep one of them. Do not remove or weaken a test of the other side. Do not commit or cancel the merge. The script finishes it.

Then run all checks again. ${work(base).replace('everything', 'Everything')} is your change now.

${notes(change)}${limitsOfThisRun}`;

export const goOn = `The last session stopped before it was finished. Look at the state of the work first, and go on until everything is complete as described.`;

/** What each reviewer of the first round looks for. They work at the same time, and share the work. */
export const looks = {
  promises: `Your part is what the change promises:
1. Every scenario in its specs. Find its test, and judge if the test would fail when the behavior breaks. When you doubt it, break the behavior in your copy and run only that test file. A test that proves nothing is a problem.
2. Every ticked task. Is it really done, with what its "verify" asks for?
3. The rules in openspec/config.yaml, such as few dependencies and one folder for each capability.
4. Words that a person reads: plain US English, short sentences, what happened and what to do next. Nothing is called proven that was only claimed.
In "scenarios", name every scenario of the specs with what you did to check it.`,
  use: `Your part is the real use. Work with the program as a person does on an ordinary day, here and on Linux ("pnpm autobuild:linux <command>" runs a command on a copy there):
1. Your own sample projects and temporary Git repositories: wrong and missing input, odd names, spaces and other scripts in paths, a folder below the project, output into a file.
2. Two at the same time. Ending it in the middle and starting it again. Another program that is slow, missing, or fails.
3. Looking at its files with ordinary tools while it works, such as an editor, a zip program or "tail -f".
4. After every failure: does the person learn what happened and what to do, and does that advice work?`,
  harm: `Your part is the damage that this change could do. Try to make it happen, in your own samples only:
1. Work or files that get lost, are written over or end up half written, also when it ends in the middle.
2. Secrets and private things in files, logs, tests or documents: names, paths, mail addresses, keys, and details of this computer. No sign-in may be read or stored.
3. Programs, files or folders of others that are stopped, changed or deleted. Only own programs may be stopped.
4. States from which nobody gets out without help.
5. A part that is built in a needlessly hard way. When several problems come from one design, report them as one, and name the simpler way that still meets the specs.`,
};

/** The same parts in words for the owner. */
export const partOf = { promises: 'promises', use: 'real use', harm: 'possible damage' };

const severity = `Severity:
- "must": work or files are lost, a secret leaks, or something of others is harmed, also when that is rare. Or on an ordinary day: a spec or task is not met, a wrong result, a crash, or a dead end. Or a scenario has no test, or one that proves nothing.
- "should": a person would notice it and can go on. Also every other failure that needs several unlikely things at the same time.
- "could": polish.
Judge by what happens and how a person gets there, and say both in "howToSeeIt". Leave nothing serious out because it is a lot of work to repair.`;

const reviewer = (change, base) => `You did not build it. Your job is to find where it does not do what its specs promise, so that the owner, who is away, can trust it. Do not fix anything.

The folder you are in is a copy of your own. It is thrown away after your answer, so you may break things in it. Read CLAUDE.md, docs/PRODUCT.md, openspec/config.yaml, the change in openspec/changes/${change} with its evidence.md, and the work itself: ${work(base)}.

Install, format, specs, lint, types and all tests have just passed for exactly this state, so do not run them all again. Run single test files, and above all the program itself. Start with what would hurt most.

A task may be open only when it stands under "Needs the owner" in evidence.md. The change is not finished before the owner has done it, so do not report that it is open. Report it as "must" when a session could have done it, or could have done more of it.

Keep each command under five minutes, and run what does not depend on each other at the same time. About half an hour is a good length for this review.`;

/** The first round. `look` is one of the parts above, and others do the rest at the same time. */
export const review = (
  change,
  look,
  earlier,
  base,
) => `Review the OpenSpec change "${change}" of this repository. ${reviewer(change, base)}

Three sessions review it at the same time. ${looks[look]}
Something serious from another part that you come across belongs in your answer too.
${earlier ? `\nEarlier reviews found these problems. Check each one again, and say in "earlier" if it is fixed. Do not report an old one again under "problems":\n${earlier}\n` : ''}
${notes(change)}${severity}

Report only what you saw or can show, with the steps to see it. If all is well, say so with an empty list.

${limitsOfThisRun}`;

/** Every later round. The whole change was reviewed before, so this one is about what is new. */
export const reviewRepairs = (
  change,
  earlier,
  base,
  looked,
) => `Review the repairs of the OpenSpec change "${change}" of this repository. ${reviewer(change, base)}

${
  looked
    ? `Others have reviewed the whole change already. New since then is what "git diff ${looked} HEAD" shows. So check:`
    : 'It was brought together with the work of another change since the last review. So check:'
}
1. Each earlier problem below. Do the steps again, and say in "earlier" if it is fixed.
2. What the repairs could have broken: use the program where the code changed, here and on Linux ("pnpm autobuild:linux <command>").
3. The same kind of problem in the places next to it.
4. New tests. Would they fail when the behavior breaks?
In "scenarios", name those that the new work touches, with what you did to check them.

Earlier problems. Do not report one of them again under "problems":
${earlier || '- None'}

${notes(change)}${severity}

Report only what you saw or can show, with the steps to see it. If all is well, say so with an empty list.

${limitsOfThisRun}`;

export const reviewRest = (missing) => `Your answer is not complete. These are missing:

${missing}

Check them now, and give the complete answer again, with everything from before.`;

export const reviewSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'whatIRan', 'scenarios', 'earlier', 'problems'],
  properties: {
    summary: { type: 'string', description: 'Two or three sentences on the state of the change' },
    whatIRan: {
      type: 'string',
      description: 'What you did with the running program, and what you saw',
    },
    scenarios: {
      type: 'array',
      description: 'Every scenario of the specs of this change',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['scenario', 'howChecked'],
        properties: {
          scenario: { type: 'string', description: 'The name after "#### Scenario:"' },
          howChecked: { type: 'string' },
        },
      },
    },
    earlier: {
      type: 'array',
      description:
        'Every problem of earlier reviews that you were given. Empty when there were none.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'fixed', 'howChecked'],
        properties: {
          id: { type: 'string', description: 'Such as P3' },
          fixed: { type: 'boolean' },
          howChecked: { type: 'string' },
        },
      },
    },
    problems: {
      type: 'array',
      description: 'New problems only',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['severity', 'title', 'where', 'howToSeeIt'],
        properties: {
          severity: { type: 'string', enum: ['must', 'should', 'could'] },
          title: { type: 'string' },
          where: { type: 'string', description: 'Scenario, task or file' },
          howToSeeIt: { type: 'string', description: 'The steps to see it' },
        },
      },
    },
  },
};

/** Reads all pending changes and says which of them can be built at the same time. */
export const planOf = (
  pending,
  finished,
  wrong = [],
) => `Work out which pending OpenSpec changes of this repository can be built at the same time. Only read. Do not change any file, and do not build anything.

Pending: ${pending.join(', ')}
Finished: ${finished.join(', ') || 'none'}

Read CLAUDE.md, docs/PRODUCT.md, and for every pending change its proposal.md, design.md, tasks.md and specs. Look at the finished code where a change builds on it.

A script will give each change to a session of its own, in a copy of the project. It starts a change as soon as everything that it needs is finished. Two mistakes are possible: a need that is missing makes a session build on something that is not there, and a need that is not real makes the owner wait for hours. So give a reason for every need, from the text.

For every pending change:
- needs: the changes, pending or finished, whose result it uses. It needs another one when a scenario or a task of it uses, extends or tests something that the other one makes. It does not need it when both only change the same file, or when it is only nicer in this order. Name only direct needs. In "why", name the task or requirement and what it uses.
- alone: why nothing else may be built next to it, or an empty text. This counts only when its own tasks or tests stop, restart or replace something that every session on this computer uses, such as Docker. Slow tests are no reason.
- files: files outside its own folders that it will probably change, such as package.json or src/cli/index.ts. The script brings changes to the same file together.
- simpler: where the change is harder than its specs ask for, and the simpler way that still meets every scenario. The usual mistakes: undoing something afterward that could have been done in a copy that is thrown away, a mechanism of its own for a case that no scenario names, and building what a finished change, Git, Node or the system already does. The session that builds it gets this advice. An empty text when you see nothing.
- split: when it has several hard parts that could be finished and reviewed one after another, how to cut it in two. Judge by the work and not by the number of lines. The owner reads this. An empty text when it is fine as it is.
- questions: only what its documents say that the owner decides, agrees to or has to do before or in the middle of the work, and that no document answers yet. Give a recommended answer. Leave out what can wait until after the change, such as points under "Workflow follow-up", and what the session can decide itself.
${wrong.length ? `\nYour last answer could not be used:\n${wrong.map((w) => `- ${w}`).join('\n')}\n` : ''}`;

export const planSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['changes'],
  properties: {
    changes: {
      type: 'array',
      description: 'Every pending change, each once',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'needs', 'alone', 'files', 'simpler', 'split', 'questions'],
        properties: {
          name: { type: 'string' },
          needs: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['change', 'why'],
              properties: { change: { type: 'string' }, why: { type: 'string' } },
            },
          },
          alone: { type: 'string', description: 'The reason, or an empty text' },
          files: { type: 'array', items: { type: 'string' } },
          simpler: { type: 'string', description: 'The advice, or an empty text' },
          split: { type: 'string', description: 'How to cut it in two, or an empty text' },
          questions: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['question', 'recommended'],
              properties: { question: { type: 'string' }, recommended: { type: 'string' } },
            },
          },
        },
      },
    },
  },
};
