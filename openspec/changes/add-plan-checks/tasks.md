## 1. The checks

- [ ] 1.1 Propose the checks of a project, and verify with sample projects in three languages
- [ ] 1.2 Try each check with a time limit and record result and time, and verify for passing, failing and hanging ones
- [ ] 1.3 Mark commands that erase data and ask before the first use, and verify that a "no" is never run
- [ ] 1.4 Repair what the last review of `add-build-plan` found in the same code, each with a test that fails before: `plan --json` loses the news when the same start ends with a question or an error, a session that is interrupted while it corrects its answer is paid a second time, and on Linux and macOS the plan file loses the right of a group to write

## 2. Integration

- [ ] 2.1 Let it find and try the checks of a real project, such as this repository, compare them with what its documents name, then run all checks and compare the result with every scenario of the spec
