## Purpose

Lets a person see at a glance if a run is working, how far it is, what was built and if it needs them, and look into each change.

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

### Requirement: Pictures are on the first screen
The first screen SHALL show the newest picture of the running change and one chosen picture of each finished change, with caption and time. Each MUST lead to all pictures of its change.

#### Scenario: Three finished changes
- **WHEN** three changes are finished and the fourth is being used live
- **THEN** the page shows one picture for each of the three, and the newest one of the fourth as soon as it is taken

#### Scenario: No picture yet
- **WHEN** the first change is still being built
- **THEN** the page says that pictures come with the first live test, in the place where they will be

#### Scenario: A change without pages
- **WHEN** a finished change adds only a command
- **THEN** its chosen command with the output stands in the place of the picture

### Requirement: Pictures can be found and compared
The page SHALL list all pictures of a change by page, with filters for size and theme, and open each in full size with its caption. A picture from before the last repair MUST be marked.

#### Scenario: Phone and dark
- **WHEN** a person chooses phone size and the dark theme
- **THEN** only these pictures are left, and the page says how many there are

#### Scenario: Before and after a repair
- **WHEN** a review showed a problem with a picture, and the problem was repaired and a new picture was taken
- **THEN** both stand next to each other, with the problem in words

### Requirement: Differences from a design are shown
When the plan names an approved design for a page, and a session decided to build it differently, the page SHALL show both pictures with the reason. These decisions MUST come before all others.

#### Scenario: A list instead of a grid
- **WHEN** the approved design has a grid, and the session built a list and gave a reason
- **THEN** the person sees the design, the page and the reason together, before the other decisions of the change

### Requirement: What needs the person is in one place
The page SHALL list everything that needs the person once, each with the reason, what depends on it, how to do it, and when. An item MUST disappear when it is done.

#### Scenario: Nothing needed
- **WHEN** nothing needs the person
- **THEN** the page says so in the place where such items would be

#### Scenario: The same task twice
- **WHEN** two changes both need a look at a real phone
- **THEN** there is one item that names both changes

#### Scenario: Not during the run
- **WHEN** the run would undo what the person does, for example because it empties the same database
- **THEN** the item says "after the run", and why

### Requirement: Times are measured and not promised
The page SHALL show how long each finished step took and how many changes are left. It MUST NOT name an end. It MAY say before when the run is probably not finished, from the times of this run, once five changes are finished.

#### Scenario: The first change
- **WHEN** only the first change is being built
- **THEN** the page shows the time so far and says that it is too early to say more

#### Scenario: Seven changes left
- **WHEN** nine changes took between one and 36 hours, and seven are left
- **THEN** the page says both, gives a time with "probably not before", and says that one long change can add more than a day

#### Scenario: Only one problem left
- **WHEN** a review found one serious problem after five in the review before
- **THEN** the page says that one is open and that another review follows, and does not say that the change is nearly finished

### Requirement: The page stays on this computer
The dashboard SHALL be reachable only from this computer and only with the address that the program gives. It MUST NOT load anything from the internet.

#### Scenario: Another page tries to read it
- **WHEN** a web page in the same browser calls the dashboard without its secret address
- **THEN** it gets no data and no picture, and cannot stop the run

#### Scenario: A file that is not a picture of the run
- **WHEN** somebody asks the dashboard for another file of the computer
- **THEN** it gives out nothing

### Requirement: A run can be controlled
A person SHALL be able to stop, continue and retry from the page. Stopping at once MUST ask first and say what happens to the work.

#### Scenario: Stop after this step
- **WHEN** a person chooses to stop after the current step
- **THEN** the page shows that it is stopping, and later that it stopped and can go on

### Requirement: Everybody can use the page
The page SHALL work with the keyboard and a screen reader, in light and dark, and from 360 px width up. A state MUST NOT be shown by color alone, and each picture MUST have its caption as text.

#### Scenario: With a screen reader
- **WHEN** a change becomes finished while the page is open
- **THEN** the screen reader says it once, and the place of the reader does not move
