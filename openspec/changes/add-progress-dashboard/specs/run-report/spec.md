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

### Requirement: The report has the chosen pictures
The report SHALL show the chosen pictures of each finished change with their captions. They MUST be files next to the report, so that it needs neither the program nor the internet.

#### Scenario: Opened a month later
- **WHEN** the copy of the run was removed, and a person opens the report
- **THEN** it still shows the chosen pictures

#### Scenario: A copy on the branch
- **WHEN** a person wants the report on the branch
- **THEN** the program says how large the pictures are and asks if they go along. Without an answer they stay out

### Requirement: The status has the same pictures
`status` SHALL name the newest picture and the chosen ones with caption, time and file, also as JSON. It MUST say the same as the dashboard and the report, also when no dashboard is open.

#### Scenario: Asked in a terminal
- **WHEN** a person asks for the status while the fourth change is being built
- **THEN** they read the state in a few lines, then the caption and the file of the newest picture, and where all pictures are

#### Scenario: Asked by an agent
- **WHEN** an agent asks for the status as JSON
- **THEN** it gets for each picture the change, page, caption, size, theme, time and file, and if it is from before the last repair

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
