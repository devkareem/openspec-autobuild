## Purpose

Lets a person see at a glance if a run is working, how far it is and if it needs them, and look into each change.

## ADDED Requirements

### Requirement: The state is clear at a glance
The first screen SHALL say if the run is working, waiting, paused or finished, which change and step it is in, how many changes are finished, and if something needs the person.

#### Scenario: Working
- **WHEN** a run reviews the fourth of twelve changes
- **THEN** the page says that it is working, "3 of 12 finished", the name of the change, "second review" and since when

#### Scenario: Waiting for a limit
- **WHEN** the agent has reached its usage limit
- **THEN** the page says that the run waits for it and goes on by itself, and does not show an error

#### Scenario: The program is not running
- **WHEN** the run ended because of a crash
- **THEN** the page says when it last worked, and how to go on

### Requirement: Words say what happens next
Each change SHALL have one of these states: finished, building, checking, in review, waits for another change, waits for you, stuck, not started. A change that waits MUST name what it waits for.

#### Scenario: Waiting for another change
- **WHEN** a change cannot start because the one it needs is stuck
- **THEN** it shows "waits for" with the name of that change

### Requirement: Each change can be looked into
The page SHALL show for each change its reviews, all problems with their state, the decisions, the checks with their times, the evidence with pictures, and the readable log.

#### Scenario: What did the review find
- **WHEN** a person opens a change that had three reviews
- **THEN** they see each review with its problems, and for each problem if it is open, repaired and reviewed, or repaired and not reviewed again

### Requirement: What needs the person is in one place
The page SHALL list everything that needs the person, each with the reason, what depends on it, and how to do it. An item MUST disappear when it is done.

#### Scenario: Nothing needed
- **WHEN** nothing needs the person
- **THEN** the page says so in the place where such items would be

### Requirement: Times are measured and not promised
The page SHALL show how long each finished step took. A forecast MUST be a range that comes from this run, and MUST NOT appear before two changes are finished.

#### Scenario: The first change
- **WHEN** only the first change is being built
- **THEN** the page shows the time so far and says that a forecast needs two finished changes

### Requirement: The page stays on this computer
The dashboard SHALL be reachable only from this computer and only with the address that the program gives. It MUST NOT load anything from the internet.

#### Scenario: Another page tries to read it
- **WHEN** a web page in the same browser calls the dashboard without its secret address
- **THEN** it gets no data and cannot stop the run

### Requirement: A run can be controlled
A person SHALL be able to stop, continue and retry from the page. Stopping at once MUST ask first and say what happens to the work.

#### Scenario: Stop after this step
- **WHEN** a person chooses to stop after the current step
- **THEN** the page shows that it is stopping, and later that it stopped and can go on

### Requirement: Everybody can use the page
The page SHALL work with the keyboard and a screen reader, in light and dark, and from 360 px width up. A state MUST NOT be shown by color alone.

#### Scenario: With a screen reader
- **WHEN** a change becomes finished while the page is open
- **THEN** the screen reader says it once, and the place of the reader does not move
