## Purpose

Finds what checks miss: an independent session tries to prove each change wrong, and the change is finished only when no serious problem is left.

## ADDED Requirements

### Requirement: The reviewer did not build it
Each review SHALL be a new session that knows the change, the code and earlier problems, but not the conversation of the builder. It MUST NOT be able to edit the project.

#### Scenario: A second review
- **WHEN** problems of the first review were repaired
- **THEN** another new session checks each of them again and looks for new ones

### Requirement: A problem can be seen
Each problem SHALL have a severity, the requirement or task it breaks, and the steps to see it. A problem without steps MUST NOT be able to stop a change.

#### Scenario: A vague doubt
- **WHEN** a reviewer reports that something "could be risky" without steps
- **THEN** it is kept as a note and does not count as serious

### Requirement: Serious problems are reviewed again
A change with a problem of severity "must" SHALL be repaired and reviewed again. Without one, smaller problems get one round of repair, and all checks run once more.

#### Scenario: Two serious problems
- **WHEN** a review finds two serious problems
- **THEN** both are repaired with a test that failed before, the checks run, and a new review follows

#### Scenario: Only small problems
- **WHEN** a review finds three small problems and no serious one
- **THEN** they are worked on once, the checks run, and the change is finished

### Requirement: Small repairs are shown as unreviewed
A problem that was repaired after the last review SHALL be shown as "repaired, not reviewed again". It MUST NOT be shown as open or as proven.

#### Scenario: After the last review
- **WHEN** a change finished with three small repairs after its last review
- **THEN** the record shows the three with this state, with the steps to look at them

### Requirement: Repeated trouble leads to a step back
From the third review with serious problems on, the program SHALL tell the session to find what the problems have in common and to make that part simpler, before it repairs single ones.

#### Scenario: The third serious review
- **WHEN** the third review in a row finds serious problems
- **THEN** the session gets the problems of all reviews, and its record names the shared cause and what it changed

### Requirement: A stuck change does not stop the others
When a change is not finished within the limits, the program SHALL keep its work on a branch of its own, go back to the last good state, and go on with every change that does not need it.

#### Scenario: One change is stuck
- **WHEN** the fourth of six changes gets stuck, and only the sixth needs it
- **THEN** the fifth is built, the sixth waits, and the person sees why

### Requirement: A second try goes on with the work
After all other changes, or when the person asks, a stuck change SHALL get one more try by a new session that starts from its kept work and all known problems.

#### Scenario: The second try works
- **WHEN** the new session solves the problems
- **THEN** the change is finished, and the changes that waited for it are built in the planned order

#### Scenario: The kept work no longer fits
- **WHEN** the kept work conflicts with changes that were finished since
- **THEN** the change is built again from the start, and the record says so

### Requirement: Decisions are recorded
Every choice that a session made where the plan left room SHALL be recorded with its reason, and be easy to find for the person.

#### Scenario: An open detail
- **WHEN** a spec does not say what happens with an empty name, and the session chose an answer
- **THEN** the record of the change has the choice and the reason in one line
