## Context

See proposal.md and docs/LESSONS.md, 6, 16, 17 and 19. The first build used a script of about 1,000 lines for one project. Its loop worked, but its checks, order and services were written for that project.

## Goals / Non-Goals

**Goals:** the loop knows nothing about a language, framework or service. All of that is in the plan.

**Non-Goals:** building several changes at once.

## Decisions

- **State is one file,** written whole to a new file and then renamed, so a crash cannot leave half of it. Each step is written down before it starts, and is safe to repeat.
- **How scenarios find their tests.** The first build looked for the words of a scenario in the test files. That is simple but asks every project to name tests like that. Here the session writes `evidence.yaml` in the folder of the change: scenario, file and name of the test. The program checks the names against the results of its own run. Test results are read in the JUnit format, which most test tools can write. The plan can name another way for a project that cannot.
- **Skipped tests** are found by comparing the results before and after: fewer tests, or tests that are now skipped. A list of words for common languages is the second way.
- **Checks are never repaired by the program.** A repeated run only tells if a failure is chance.
- **Fast checks run first,** by the times of this run, and a failure ends the round early. Before a review and at the end, all of them run. Checks that the plan marks as independent may run side by side. No check is left out to save time.
- **Tries inside of a test tool are read from its results.** Many tools repeat a failed test or start a crashed process again, and then report a pass. The number of tries is in the JUnit file or in the output. Where a tool can be told not to repeat, the plan does that.
- **Random data.** The output of a failed test stays complete, because the numbers to repeat it are in there. The prompt tells the session to repeat exactly this case before it changes something.
- **Prompts are files** with named gaps, not strings in the code, so that people can read and correct them. They say what is wanted and what is forbidden, and name the checks of the plan.
- **The trial project** has three small changes: one alone, one that needs the first, and one with a trap that tests usually miss. It is a small web page with a server, without Docker.

## Risks / Trade-offs

- [A project's tests cannot write JUnit] → Fall back to names in the output, and mark the proof as weaker.
- [A session deletes a test and says it is not needed] → The number of tests may only go down with a reason in the evidence, and the review sees it.
