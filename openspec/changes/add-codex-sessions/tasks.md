## 1. Try it

- [ ] 1.1 Read the current documents of Codex, run it by hand with start, continue, schema and a limit on Windows, and on Linux when it is signed in there, correct docs/FACTS.md, and verify that the recorded output is saved as fixtures without anything private

## 2. The adapter

- [ ] 2.1 Write the adapter, and verify that it passes the tests of the contract
- [ ] 2.2 Map its failures and cost, and verify with the recorded output: a limit, no money, a lost session, a crash, no cost
- [ ] 2.3 Start read-only sessions with it, and verify with a session that writes a file through a command

## 3. Before use

- [ ] 3.1 Show both agents in the command `builder`, and verify: both ready, one missing, one not signed in, one too old
- [ ] 3.2 Show the advice on signing in, and verify that it appears for a ChatGPT login only and names its source
- [ ] 3.3 Describe in docs/add-a-builder.md how to add one, and verify that the scripted agent follows the same steps

## 4. Integration

- [ ] 4.1 Do the same tiny task with both agents in a sample project, compare the two records, run all checks and compare the result with every scenario of the spec
