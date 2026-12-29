## 1. Trial project and decision

- [ ] 1.1 Write the trial project with three planned changes and a trap, and verify that OpenSpec accepts it and its checks pass
- [ ] 1.2 Run Conflux on a copy of it. Write down in docs/conflux-trial.md what it built, how it proved it, what it asked, and if it runs on Windows. Verify that the owner decided to go on before the next group starts

## 2. State

- [ ] 2.1 Save and read the state safely, and verify by ending the program at every step of a scripted run
- [ ] 2.2 Add `start`, `status` and `stop`, and verify double starts, both ways to stop, and the status as text and JSON: working, stopped, crashed

## 3. Build and check

- [ ] 3.1 Write the prompt for building, and verify that it names the checks and limits of the plan and nothing of a certain project
- [ ] 3.2 Run the checks of the plan with time limits, and verify passing, failing, hanging and unreliable ones
- [ ] 3.3 Send failures back up to the limit, and verify the rounds with the scripted agent
- [ ] 3.4 Order checks by their time and end a round at the first failure, and verify that all of them ran before a change goes on

## 4. No shortcuts

- [ ] 4.1 Lock specs, tasks, other changes and the plan, and verify each with a scripted agent that cheats
- [ ] 4.2 Read test results, and verify skipped, removed and lonely tests in three languages
- [ ] 4.3 Match scenarios with tests that really ran, and verify a missing and an invented one
- [ ] 4.4 Find tests that passed only in a second try of their tool, and verify with a repeated test and with a test process that crashed and was started again

## 5. Finish

- [ ] 5.1 Archive, validate and commit, and verify that the next change sees the new specs
- [ ] 5.2 Keep the computer awake, and verify on Windows, macOS and Linux that it may sleep again afterward

## 6. Integration

- [ ] 6.1 Build the trial project with Claude Code from start to end, stop it once in the middle, then run all checks and compare the result with every scenario of the spec
