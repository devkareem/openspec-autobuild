## Context

See proposal.md and docs/LESSONS.md, 16.

## Goals / Non-Goals

**Goals:** the only way to finish a change is to build it.

**Non-Goals:** judging if a test is good. The review does that.

## Decisions

- **How scenarios find their tests.** The first build looked for the words of a scenario in the test files. That is simple but asks every project to name tests like that. Here the session writes `evidence.yaml` in the folder of the change: scenario, file and name of the test. The program checks the names against the results of its own run. Test results are read in the JUnit format, which most test tools can write. The plan can name another way for a project that cannot.
- **Skipped tests** are found by comparing the results before and after: fewer tests, or tests that are now skipped. A list of words for common languages is the second way.
- **Tries inside of a test tool are read from its results.** Many tools repeat a failed test or start a crashed process again, and then report a pass. The number of tries is in the JUnit file or in the output. Where a tool can be told not to repeat, the plan does that.

## Risks / Trade-offs

- [A project's tests cannot write JUnit] → Fall back to names in the output, and mark the proof as weaker.
- [A session deletes a test and says it is not needed] → The number of tests may only go down with a reason in the evidence, and the review sees it.
