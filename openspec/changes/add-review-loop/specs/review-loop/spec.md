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

### Requirement: A long change gets a new session
When five reviews of a change have found serious problems, the program SHALL give the repairs to a new session, with the work, all problems and all decisions so far. This MUST NOT count as a second try.

#### Scenario: The fifth serious review
- **WHEN** the fifth review of a change finds a serious problem
- **THEN** a new session repairs it, and the record says when and why the session changed

### Requirement: Decisions are recorded
Every choice that a session made where the plan left room SHALL be recorded with its reason, and be easy to find for the person. A choice that differs from an approved design or document MUST be marked and come first.

#### Scenario: An open detail
- **WHEN** a spec does not say what happens with an empty name, and the session chose an answer
- **THEN** the record of the change has the choice and the reason in one line

#### Scenario: Different from the design
- **WHEN** a session builds a list where the approved design has a grid
- **THEN** this stands at the top of the decisions of the change, with the reason and the name of the design
