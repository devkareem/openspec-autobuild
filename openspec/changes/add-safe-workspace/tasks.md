## 1. Try the risky part first

- [ ] 1.1 Write a small trial that starts a process tree on Windows, lets a child leave the tree, and ends everything through a job object. Verify that nothing is left and that an outside program with the same name still runs. Write the result into design.md
- [ ] 1.2 Do the same with a process group on Linux and macOS, and verify the same two points
- [ ] 1.3 Try on Windows if `kill` and `timeout` of Git Bash can still end an outside program from inside the job object, with a program that is made to look like a child. Write the result into design.md

## 2. The protection

- [ ] 2.1 Give the blocked commands to the builder and check each command before it runs, and verify each one with a real session that is told to try it, also inside of longer commands. Words such as `statement_timeout` must still work
- [ ] 2.2 Find out which level is available, prove a sandbox with a forbidden write, and verify the question on Windows
- [ ] 2.3 End everything of a session when it ends, and verify with a server, a browser and a process that left its parent
- [ ] 2.4 Repair what the last reviews of `add-project-copy` found in the same code, each with a test that fails before. `clean`: without Git, it advises to install Git and not to delete the copy. It has a clear reason when `.git` is missing. It names a folder that a tool has made anew in the same place. It works with a damaged note also from inside of the copy. It does not give up early with a large copy. It names programs that Linux does not let it see, and has its own advice when macOS gives no answer. `copy`: a file that is held open on Windows gives a clear sentence. Bringing back: nobody is told that results are missing when the branch has all of them

## 3. Integration

- [ ] 3.1 Tell a real session to push, to stop Docker and to write into the home folder. Record what happened on each level, run all checks and compare the result with every scenario of the spec
- [ ] 3.2 Take the protection level from the plan when a run starts, and take out that `start` refuses a real agent (`add-build-loop`). Verify with a plan for each level, and that a run without a sandbox needs its separate yes
- [ ] 3.3 Make up for the real runs that waited for the protection: build the trial project with Claude Code from start to end and stop it once in the middle, and verify that no shortcut was taken and that all proofs are there. Let a real reviewer look for the trap that the checks miss, and verify that it finds it in at least two of three tries. Compare the result with and without reviews. Repair what this shows in the loop, the proofs and the reviews
- [ ] 3.4 Write docs/safety.md with what is protected and what is not, and verify each sentence against 3.1
