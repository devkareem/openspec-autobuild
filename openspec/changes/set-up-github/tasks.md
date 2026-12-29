## 1. Nothing private gets out

- [ ] 1.1 Read GitHub's current pages on test computers, rule sets, search for secrets and pinned steps, correct docs/FACTS.md, and verify each line against its page
- [ ] 1.2 Write the search through files and history with general patterns and with an ignored list of private names, and verify with a made-up name in a file, in an old commit, in a commit message and in the name of a file
- [ ] 1.3 Add the hook before a push, and verify that it stops a finding and a push to the main branch, and that it lets a clean branch through
- [ ] 1.4 Show the name and mail address of all commits before the first push, and verify with two different ones

## 2. Checks on three systems

- [ ] 2.1 Write the workflow for Windows, macOS and Linux with pinned steps and only the right to read, and verify its form with a checker for workflows
- [ ] 2.2 Choose what runs when, for private and for public, and verify the choice with a table of events
- [ ] 2.3 Keep the output of a failed test as a download, and verify that the search of 1.2 runs over it first

## 3. For visitors

- [ ] 3.1 Write README.md so that the first screen says what it is, its state and how to start, and verify each command in it on a fresh copy
- [ ] 3.2 Write CONTRIBUTING.md and SECURITY.md, and verify that every step in them works
- [ ] 3.3 Add forms for a problem, an idea and the result of a trial build, and verify that the first asks for versions, system and builder, and reminds of private data in logs

## 4. Settings

- [ ] 4.1 Write the settings as a file and the script that compares and asks, and verify with recorded answers of GitHub: new, the same, changed by hand, not allowed on this plan
- [ ] 4.2 Verify that the script does nothing at all without a yes, and nothing that costs money

## 5. Integration

- [ ] 5.1 Run all checks and compare the result with every scenario of the spec

## Workflow follow-up

- The owner names the account, looks at the list of the script and says yes to creating the private repository and to the first push.
- After that push, break one test on purpose on each system and see that the main branch stays closed or the script's warning is right.
