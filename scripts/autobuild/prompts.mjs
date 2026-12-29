import { changes, limits } from './config.mjs';

const notes = (change) => {
  const text = changes.find((c) => c.name === change)?.notes;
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
- The Git data of this repository is shared with the owner's own folder. Do not commit, stash, switch branches or change Git settings here. The script commits when all checks pass. Tests that need a repository create their own in the temporary folder.`;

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
Only what truly needs a person, an account or money, each thing once, with when it can be done. Leave it empty when there is nothing.`;

const finished = (
  change,
) => `- Every task in tasks.md is really done and ticked. Points under "Workflow follow-up" are for the owner and not for you.
- Every scenario in its specs works and has a test that fails when the behavior breaks. "pnpm autobuild:scenarios ${change}" finds none missing: one test file holds the names of the requirement and of the scenario, for example as describe and it.
- "pnpm install --frozen-lockfile", "pnpm format:check", "pnpm check" and "pnpm specs" pass here, and "pnpm check" passes on Linux with "pnpm autobuild:linux".
- No test is skipped, repeats itself after a failure or passes only sometimes. A test with random data prints what is needed to repeat a failed try.
- You ran the finished feature for real, not only its tests, also with awkward input, and looked at the result.`;

export const implement = (
  change,
) => `Build the OpenSpec change "${change}" of this repository completely, with the openspec-apply-change skill.

Start with CLAUDE.md, docs/PRODUCT.md, docs/LESSONS.md, docs/FACTS.md, openspec/config.yaml, every file of the change, and the finished code that it builds on. Follow the patterns that are already there.

${notes(change)}The change is finished when all of this is true. The script checks it after you, and another session then tries to prove you wrong:
${finished(change)}

${evidence(change)}

${limitsOfThisRun}

Take the time this needs. Finish with a short summary of what works now and anything that is not perfect.`;

export const fixChecks = (
  change,
  report,
) => `The script ran its checks on "${change}" and these did not pass:

${report}

Find the cause and fix it. Do not weaken a test or a check to get past it. Run the failing checks yourself before you finish, and keep evidence.md up to date.

${notes(change)}${limitsOfThisRun}`;

const stepBack = `
Reviews keep finding serious problems in this change, so fixing them one by one is not enough. Before you change anything:
1. Name what the problems of all reviews have in common. Usually one part has too many states, or two parts disagree about who decides.
2. Make that part simpler, so that this kind of problem cannot happen, also where nobody has looked yet. Taking code away is better than adding another special case. When the specs leave room, choose the behavior with the fewest states.
3. Test that part as a whole and not only the reported steps. Where things happen at the same time or in any order, write a test that plays random sequences of steps against a simple model, and checks what must always be true.
Write the shared cause and what you changed under Decisions in evidence.md.
`;

const howToFix = `Fix every problem marked "must". Fix the others too when that is right and small. For each problem, first write or correct a test that shows it, then fix it. If you are sure that a problem is wrong, prove it with a test and explain it in evidence.md under Decisions.`;

export const fixProblems = (
  change,
  problems,
  again = false,
) => `Another session reviewed "${change}" and used the running program. It found these problems:

${problems}
${again ? stepBack : ''}
${howToFix} Then run all checks again.

${notes(change)}${limitsOfThisRun}`;

const newcomer = (change) =>
  `Its work is in the repository: everything since the last commit named "${change}: start". You did not write it, so read CLAUDE.md, docs/PRODUCT.md, docs/LESSONS.md, the files of the change with its evidence.md, and the code first.`;

/** A new session goes on after many reviews, because the one that built the change kept missing something. */
export const takeOver = (
  change,
  problems,
  solved,
) => `You take over the OpenSpec change "${change}". ${limits.newSessionAfter} reviews of it found serious problems, so somebody with fresh eyes goes on. ${newcomer(change)}

These problems are open:

${problems}

These were found by earlier reviews and worked on:

${solved || '- None'}
${stepBack}
${howToFix}

${notes(change)}The change is finished when all of this is true. Another session then tries to prove you wrong:
${finished(change)}

${evidence(change)}

${limitsOfThisRun}`;

/** The second try of a change that got stuck. Its work is back in the repository. */
export const goOnWithStuck = (
  change,
  { why, problems, conflicts },
) => `The OpenSpec change "${change}" was put aside, because it was not finished within the limits. ${newcomer(change)}
${
  conflicts?.length
    ? `\nSince then, other changes were finished, and Git could not bring both together in these files:\n${conflicts.map((f) => `- ${f}`).join('\n')}\nDo that first, so that both sides keep working. Do not commit or cancel the merge. The script finishes it.\n`
    : ''
}
Why it was put aside:

${why}
${problems ? `\nWhat reviews found and nobody has confirmed as fixed:\n\n${problems}\n` : ''}${stepBack}
Repair every failed check. ${howToFix}

${notes(change)}The change is finished when all of this is true. Another session then tries to prove you wrong:
${finished(change)}

${evidence(change)}

${limitsOfThisRun}`;

export const goOn = `The last session stopped before it was finished. Look at the state of the work first, and go on until everything is complete as described.`;

export const review = (
  change,
  earlier,
) => `Review the OpenSpec change "${change}" of this repository. You did not build it. Your job is to find where it does not do what its specs promise, so that the owner, who is away, can trust it. You cannot edit files, and you should not fix anything.

Read CLAUDE.md, docs/PRODUCT.md, openspec/config.yaml, the change in openspec/changes/${change}, and the code since the last commit named "${change}: start". Then check:
1. Every scenario in its specs. Find its test, and judge if the test would fail when the behavior breaks. A test that proves nothing is a problem.
2. Every ticked task. Is it really done, with what its "verify" asks for?
3. The real behavior. Run the program with your own input, in your own sample projects and temporary Git repositories outside this repository: wrong and missing input, odd names, spaces and other scripts in paths, a folder below the project, output into a file, two at the same time.
4. The rules in openspec/config.yaml, such as: Windows first and also Linux ("pnpm autobuild:linux" runs the checks there), few dependencies, one folder for each capability, only own programs are stopped, no sign-in is read or stored.
5. Private things: names, paths, mail addresses, keys, and details of this computer in recordings, tests and documents.
6. Words that a person reads: plain US English, short sentences, what happened and what to do next. Nothing is called proven that was only claimed.
${earlier ? `\nEarlier reviews found these problems. Check each one again, say in "earlier" if it is fixed, and look for new ones. Do not report an old one again under "problems":\n${earlier}\n` : ''}
${notes(change)}Severity:
- "must": a spec or task is not met, data is lost or leaks, a program of others can be stopped, a wrong result, a crash, a dead end, or a missing or empty test for a scenario.
- "should": it works, but a person would notice it.
- "could": polish.

Report only what you saw or can show, with the steps to see it. If all is well, say so with an empty list. In "scenarios", name every scenario of the specs with what you did to check it.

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
