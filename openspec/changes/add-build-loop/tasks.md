## 1. State

- [ ] 1.1 Save and read the state safely, and verify by ending the program at every step of a scripted run
- [ ] 1.2 Add `start`, `status` and `stop`, and verify double starts, both ways to stop, and the status as text and JSON: working, stopped, crashed

## 2. Build and check

- [ ] 2.1 Take the agreed files and values from the plan, and verify with a plan that has each of them and one that has none. Until `add-safe-workspace` brings the protection levels, `start` refuses to run a real agent and says why. Verify that only the scripted agent of the tests gets through
- [ ] 2.2 Leave the task and the answer of a session as they are when a value is known as a secret only by the name of its variable, and verify with `DB_PASSWORD=postgres` that both keep the word and that logs and records do not. Verify too that the tests pass in a terminal with real keys of an agent
- [ ] 2.3 Write the prompt for building, and verify that it names the checks and limits of the plan and nothing of a certain project
- [ ] 2.4 Run the checks of the plan with time limits, and verify passing, failing, hanging and unreliable ones
- [ ] 2.5 Send failures back up to the limit, and verify the rounds with the scripted agent
- [ ] 2.6 Order checks by their time and end a round at the first failure, and verify that all of them ran before a change goes on

## 3. Finish

- [ ] 3.1 Archive, validate and commit, and verify that the next change sees the new specs
- [ ] 3.2 Keep the commits of finished changes as they are, and verify with a scripted session that amends one, one that removes one and one that changes the branch. Without this, the branch of the run stays where it is after such a session (`add-project-copy`, P82)
- [ ] 3.3 Give a newly approved plan to the run between two changes, and verify: a new change, a new answer, a removed change, and an edit of the change that is being built
- [ ] 3.4 Keep the computer awake, and verify on Windows, macOS and Linux that it may sleep again afterward

## 4. Integration

- [ ] 4.1 Build the trial project with the scripted agent from start to end, stop it once in the middle, then run all checks and compare the result with every scenario of both specs
