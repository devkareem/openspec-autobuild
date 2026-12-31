## 1. The file

- [x] 1.1 Define and check the format of `openspec/autobuild.yaml`, and verify the messages for wrong names, missing fields and a newer version
- [x] 1.2 Write it again without losing comments, order or answers of the person, and verify with edited examples

## 2. The order

- [x] 2.1 Read which requirements each change adds, modifies, removes and renames, and verify that dependencies follow from them
- [x] 2.2 Ask a read-only session for needs and reasons, and verify with the scripted agent that wrong names and nonsense are refused
- [x] 2.3 Sort, find circles and set aside what is not ready, and verify with random sets of changes that no change ever comes before one it needs

## 3. Approval

- [x] 3.1 Show the plan and take the approval, and verify that any later edit of the plan or a change needs a new one
- [x] 3.2 Describe the file in docs/plan-file.md, and verify that its example passes the check of 1.1

## 4. Integration

- [x] 4.1 Make the plan of a real project with more than five changes, such as this repository, compare the order with one written by hand, then run all checks and compare the result with every scenario of the spec
