## ADDED Requirements

### Requirement: Checks are found and tried
The program SHALL propose the commands that check this project, and run each one once on the unchanged project before the plan can be approved.

#### Scenario: All checks pass
- **WHEN** the project has working commands for lint, types and tests
- **THEN** the plan lists each with its command and the time it took

#### Scenario: A check already fails
- **WHEN** the tests fail before anything was built
- **THEN** the person sees the failure, and chooses to repair it first or to leave the check out. The choice is part of the plan

#### Scenario: No tests at all
- **WHEN** no command tests the project
- **THEN** the plan says clearly that nothing can be proven by tests, and proposes to add a way to test as the first step

### Requirement: Commands that erase data need a yes
The program SHALL mark each command that resets, erases or replaces data, and MUST NOT run it before the person agreed to that command.

#### Scenario: A database reset
- **WHEN** a check empties the local database
- **THEN** the person is told which database that is, and is asked before the command runs for the first time

#### Scenario: The person says no
- **WHEN** the person does not agree
- **THEN** the command is left out, and the plan names what can no longer be proven
