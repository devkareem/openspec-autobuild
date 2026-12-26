## 1. The program

- [ ] 1.1 Set up TypeScript, lint, format and Vitest with one command `pnpm check`, and verify that it passes and that a broken import between two capability folders fails it
- [ ] 1.2 Add the command with help, version and exit codes, and verify with tests that start the compiled program
- [ ] 1.3 Write small sample projects as test fixtures: empty, three changes, invalid change, all archived, and verify each with OpenSpec itself

## 2. Talking to OpenSpec

- [ ] 2.1 Find the project's OpenSpec or the one of the computer, compare versions, and verify the messages for missing and too old
- [ ] 2.2 Read the changes, their tasks and their validation, and verify against the fixtures. A wrong JSON shape gives a clear error

## 3. The scan

- [ ] 3.1 Work out the four states with their reasons, and verify each with a test
- [ ] 3.2 Print a readable list and the JSON, and verify that both have the same content
- [ ] 3.3 Verify with a test that a scan leaves files, Git state and timestamps as they were

## 4. Integration

- [ ] 4.1 Run all checks on Windows and in a Linux container, and compare the result with every scenario of the spec
