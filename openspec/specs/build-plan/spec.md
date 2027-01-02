# build-plan Specification

## Purpose

Turns the unfinished changes of a project into an order and a set of checks that a person can understand, correct and approve before a run.

## Requirements

### Requirement: Each change has its place and reason
The plan SHALL contain every change that can be built, in an order where each one comes after the changes it needs. Each dependency MUST have a reason in one sentence.

#### Scenario: A change builds on another
- **WHEN** a grocery list needs the weekly plan of another unfinished change
- **THEN** the weekly plan comes first, and the plan says what the grocery list uses from it

#### Scenario: A change that is not ready
- **WHEN** a change cannot be built as it is
- **THEN** it is listed apart with the reason, together with the changes that wait for it

### Requirement: Dependencies in the specs are kept
When a change modifies, removes or renames something that another unfinished change adds, the program SHALL put it after that change, whatever an agent proposes.

#### Scenario: The agent misses a dependency
- **WHEN** change B modifies a requirement that change A adds, and the proposed order has B first
- **THEN** the plan has A first and names the requirement as the reason

### Requirement: A circle is not guessed away
The program SHALL refuse a plan in which changes need each other in a circle, and name the changes and reasons.

#### Scenario: Two changes need each other
- **WHEN** A needs B and B needs A
- **THEN** the program shows both reasons and asks the person which one to drop

### Requirement: The plan belongs to the person
The plan SHALL be one readable file in the project. When it is made again, everything that the person changed MUST stay.

#### Scenario: Own order
- **WHEN** a person moves a change in the file and makes the plan again after adding a new change
- **THEN** their order stays, and only the new change is added

#### Scenario: A mistake in the file
- **WHEN** the file names a change that does not exist
- **THEN** the program names the line and the closest existing name

### Requirement: Only an approved plan is run
A run SHALL start only when a person approved the plan as it is. A later change of the plan, or of a planned change, MUST lead to a new approval.

#### Scenario: Changed after approval
- **WHEN** a spec was edited after the plan was approved
- **THEN** the start stops, shows what changed, and asks for approval again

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

### Requirement: What the person passes on stays hidden
The program SHALL hide whatever a check prints from the files and variables that the plan passes on, unless the last commit has it too. It MUST NOT matter what it looks like or where it stands. The value of a variable that the person has named as a secret SHALL always be hidden.

#### Scenario: A failed check prints a password
- **WHEN** a check fails and prints a password from a file that the plan passes on
- **THEN** the screen, the log and the JSON name the file and the line in its place

#### Scenario: A word that the code has too
- **WHEN** the settings have a word that also stands in the last commit, such as `test`
- **THEN** it stays readable, because everybody who has the code can read it there

#### Scenario: A value named as a secret
- **WHEN** the person has named a variable under `secrets`, and the last commit has its value too
- **THEN** it is hidden in the output of a check and in the question about erasing data
