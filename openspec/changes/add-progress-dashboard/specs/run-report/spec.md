## Purpose

Tells a person after a run, in plain words, what was built, what was proven, what was decided without them and what they have to do.

## ADDED Requirements

### Requirement: A report is always there
The program SHALL write a report after every finished or stuck change and at the end of a run. It MUST be readable without the program.

#### Scenario: The run was stopped
- **WHEN** a person stops a run in the middle
- **THEN** the report has the state up to that step

### Requirement: The report starts with what matters
The report SHALL begin with what is finished and what is not, followed by what needs the person. Details come after that.

#### Scenario: Ten of twelve finished
- **WHEN** a run ends with one stuck change and one that waited for it
- **THEN** the first lines name both, the reason, and the next step for each

### Requirement: Claims and proofs are kept apart
The report SHALL show as proven only what the program ran or saw itself. Statements of a session MUST be marked as such.

#### Scenario: A scenario without live test
- **WHEN** a scenario passed its test but was not used live
- **THEN** the report says "tested" and not "used live"

#### Scenario: Something was not tested
- **WHEN** a scenario was excused in the approved plan
- **THEN** the report lists it as not tested, with the reason

### Requirement: Problems have an honest state
The report SHALL name each problem that a person should look at with its state. A repaired problem MUST NOT be under a heading that says it is left.

#### Scenario: Repaired after the last review
- **WHEN** a small problem was repaired after the last review
- **THEN** it is under "Repaired, not reviewed again", with the steps to look at it
