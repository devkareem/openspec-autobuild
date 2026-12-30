## 1. Contract and scripted agent

- [x] 1.1 Define the contract with its events, result and kinds of failure, and verify it with a set of tests that every adapter has to pass
- [x] 1.2 Write the scripted agent, and verify that it passes these tests and can play a limit, a crash, a hang and a lost session

## 2. Claude Code

- [x] 2.1 Read the current documents of Claude Code's headless mode, correct docs/FACTS.md, and verify the corrected facts with the recorded output of a small real session, which becomes a test fixture
- [x] 2.2 Write the adapter with start, continue, structured answer and read-only, and verify it against the recorded output
- [x] 2.3 Map every way a session can end to a kind of failure, and verify each with a recorded or built example
- [x] 2.4 Keep the last reported cost of each session, and verify with the recorded output of a session that was continued twice that the total of a run counts nothing twice

## 3. Keeping sessions alive

- [x] 3.1 Wait and continue after limits, and verify with a clock that the test controls
- [x] 3.2 Continue or restart broken sessions up to four times, and verify each path with the scripted agent
- [x] 3.3 Stop a silent session with all its child processes, and verify on Windows and Linux that none is left

## 4. Records and limits

- [x] 4.1 Write logs and step lines with secrets replaced, and verify with a secret that is split over two pieces of output
- [x] 4.2 Keep the limits on time and money, and verify that no session starts after them
- [x] 4.3 Add the check before use, and verify the three answers: ready, not signed in, too old

## 5. Integration

- [x] 5.1 Run one real session that is stopped in the middle and continued, then run all checks and compare the result with every scenario of the spec
