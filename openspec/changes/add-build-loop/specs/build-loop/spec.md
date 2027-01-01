## Purpose

Builds the changes of an approved plan one after another without a person, and accepts a change only after the program itself has checked it.

## ADDED Requirements

### Requirement: Changes are built in order
The run SHALL build one change at a time, in the order of the plan, each in its own session. A change starts only when every change it needs is finished.

#### Scenario: Three changes
- **WHEN** a plan has three changes and all go well
- **THEN** each is built in its own session, and the project has one commit or more for each, in the planned order

### Requirement: The program runs the checks itself
After a session ends, the program SHALL run every check of the plan itself. What the session said about them MUST NOT count.

#### Scenario: The session was wrong
- **WHEN** a session says that all tests pass, and one fails when the program runs them
- **THEN** the change is not finished, and the failure goes back to the session

### Requirement: Failed checks go back
The program SHALL give the output of failed checks to a session to repair, up to the number of rounds in the plan.

#### Scenario: Repaired in the second round
- **WHEN** a check fails twice and passes after the second repair
- **THEN** all checks run once more from the start, and the change goes on

#### Scenario: A test that fails by chance
- **WHEN** a check fails, and passes when it is repeated without a change
- **THEN** the check is recorded as unreliable, the session is told to find the reason, and the pass alone does not count

### Requirement: A finished change is archived
When a change passed everything, the program SHALL archive it with OpenSpec, check that all specs are valid, and commit it on the branch of the run.

#### Scenario: Specs of the next change
- **WHEN** the first change is archived
- **THEN** its specs are part of the project before the session of the next change starts

#### Scenario: Archiving fails
- **WHEN** OpenSpec cannot archive a change
- **THEN** the change is not shown as finished, and the message of OpenSpec is kept

### Requirement: Finished changes stay finished
A session MUST NOT change the commits of a finished change. After each session, the program SHALL check that these commits are still part of the branch of the run. When they are not, it MUST bring them back and keep what the session has made.

#### Scenario: A session writes a finished commit anew
- **WHEN** a session amends or removes the commit of an earlier change
- **THEN** that commit is back before the checks run, the files of the session are kept, and the next result reaches the branch of the person

### Requirement: A run goes on where it stopped
After a stop, a crash or a restart of the computer, the program SHALL go on with the same change and the same session, and MUST NOT repeat finished changes.

#### Scenario: The computer restarted
- **WHEN** the computer restarts while the third change is built, and the person starts the run again
- **THEN** the first two stay finished, and the third goes on with its files

#### Scenario: Started twice
- **WHEN** a run is active and somebody starts it again
- **THEN** the second start says so and changes nothing

### Requirement: The state can be asked at any time
`status` SHALL say in a few lines if the run is working, which change and step it is in and since when, how many changes are finished, and what needs the person, also as JSON. It MUST NOT disturb the run.

#### Scenario: In the middle of a run
- **WHEN** a person asks for the status from another terminal
- **THEN** they get the answer at once, and the run goes on

#### Scenario: After a crash
- **WHEN** the run ended because of a crash
- **THEN** the status says when it last worked and how to go on

### Requirement: A run can be stopped
A person SHALL be able to stop a run after the current step, or at once. Both MUST keep the work.

#### Scenario: Stop at once
- **WHEN** a person stops the run at once
- **THEN** the session and everything it started end within ten seconds, and the run can go on later

### Requirement: The computer stays awake
The program SHALL ask the system not to sleep while a run is active, without changing settings, and MUST say when it cannot.

#### Scenario: A laptop at night
- **WHEN** nobody touches the computer for an hour during a run
- **THEN** it does not sleep, and it can sleep again after the run
