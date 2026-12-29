## 1. The file

- [ ] 1.1 Define and check the format of `openspec/autobuild.yaml`, and verify the messages for wrong names, missing fields and a newer version
- [ ] 1.2 Write it again without losing comments, order or answers of the person, and verify with edited examples

## 2. The order

- [ ] 2.1 Read which requirements each change adds, modifies, removes and renames, and verify that dependencies follow from them
- [ ] 2.2 Ask a read-only session for needs and reasons, and verify with the scripted agent that wrong names and nonsense are refused
- [ ] 2.3 Sort, find circles and set aside what is not ready, and verify with random sets of changes that no change ever comes before one it needs

## 3. The checks

- [ ] 3.1 Propose the checks of a project, and verify with sample projects in three languages
- [ ] 3.2 Try each check with a time limit and record result and time, and verify for passing, failing and hanging ones
- [ ] 3.3 Mark commands that erase data and ask before the first use, and verify that a "no" is never run

## 4. Approval

- [ ] 4.1 Show the plan and take the approval, and verify that any later edit of the plan or a change needs a new one
- [ ] 4.2 Describe the file in docs/plan-file.md, and verify that its example passes the check of 1.1
- [ ] 4.3 Give a newly approved plan to the run between two changes, and verify: a new change, a new answer, a removed change, and an edit of the change that is being built

## 5. Integration

- [ ] 5.1 Make the plan of a real project with more than five changes, compare the order with one written by hand, then run all checks and compare the result with every scenario of the spec
