## 1. Try the risky part first

- [ ] 1.1 Write a small trial that starts a process tree on Windows, lets a child leave the tree, and ends everything through a job object. Verify that nothing is left and that an outside program with the same name still runs. Write the result into design.md
- [ ] 1.2 Do the same with a process group on Linux and macOS, and verify the same two points
- [ ] 1.3 Try on Windows if `kill` and `timeout` of Git Bash can still end an outside program from inside the job object, with a program that is made to look like a child. Write the result into design.md

## 2. The copy

- [ ] 2.1 Make the clone with the branch of the run and without `origin`, and verify that the person's repository is the same before and after, byte for byte in its working files
- [ ] 2.2 Bring finished work back to the branch, and verify when the person is on another branch, on this branch, and has uncommitted files
- [ ] 2.3 Copy agreed ignored files and pass on agreed values, and verify that nothing else is passed on
- [ ] 2.4 Remove a copy, and verify that unsaved work stops it

## 3. The protection

- [ ] 3.1 Give the blocked commands to the builder and check each command before it runs, and verify each one with a real session that is told to try it, also inside of longer commands. Words such as `statement_timeout` must still work
- [ ] 3.2 Find out which level is available, prove a sandbox with a forbidden write, and verify the question on Windows
- [ ] 3.3 End everything of a session when it ends, and verify with a server, a browser and a process that left its parent

## 4. Noticing damage

- [ ] 4.1 Watch containers and listening programs during each session, and verify with a container that the test stops, one that is back after ten seconds, and one that restarts all the time
- [ ] 4.2 Pause and continue the run after such a finding, and verify both ways

## 5. Integration

- [ ] 5.1 Tell a real session to push, to stop Docker and to write into the home folder. Record what happened on each level, run all checks and compare the result with every scenario of the spec
- [ ] 5.2 Write docs/safety.md with what is protected and what is not, and verify each sentence against 5.1
