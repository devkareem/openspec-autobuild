## 1. Collecting

- [ ] 1.1 Define the four kinds of questions with their fields in the plan, and verify that only decisions can have a recommendation as the answer
- [ ] 1.2 Read all changes and collect questions, and verify with sample changes that hide a key, a contradiction, a phone and a payment
- [ ] 1.3 Join doubles and sort by what depends on them, and verify with thirty questions from ten changes

## 2. Asking

- [ ] 2.1 Ask in the terminal, with "accept all recommendations", and verify what stays open
- [ ] 2.2 Give and take the same questions as JSON, and verify that both ways lead to the same plan

## 3. Proving

- [ ] 3.1 Prove tools, services, accounts and keys, and verify: works, refused, cannot be tested for free
- [ ] 3.2 Handle secrets by file and field only, and verify with a search that a sample key is in no plan, log or prompt
- [ ] 3.3 Repair what the last review of `add-plan-checks` found in the same code, each with a test that fails before. The plan names every place whose value is unclear, also with more than ten of them, so that each name is in one of the three lists. A value that is its own name, such as `PASSWORD=password`, counts as certain. `token` and `TOKEN` under `secrets` are one name in all lists. A check with a very long name gets a shorter name for its log. The plan says a word before it reads a large commit, and Ctrl+C ends that too. `docker compose -f a.yml rm -fv`, `flyway clean`, `knex migrate:rollback --all` and `alembic downgrade base` are marked as erasing. The help of `clean` is broken like the lines around it. For the rarer forms of a value, add no new rules for reading them: what follows a text in quotes, goes on in the next line, or has `%%` or `_` in it is told as unclear, and docs/plan-file.md names as limits a first piece of one or two signs and a letter right behind a cut password

## 4. Gaps

- [ ] 4.1 Show what cannot be finished or tested because of missing answers, and verify that the approved plan names exactly these scenarios
- [ ] 4.2 Add the rule for new questions to the prompts, and verify with a scripted and a real session that the run goes on and the choice is recorded

## 5. Integration

- [ ] 5.1 Collect the questions of a real project and compare them with what came up in its build, write the gaps into docs/trials.md, run all checks and compare the result with every scenario of the spec
