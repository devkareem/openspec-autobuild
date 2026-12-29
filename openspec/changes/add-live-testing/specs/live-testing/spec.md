## Purpose

Shows that a change works in the running project and not only in its tests, and keeps evidence that a person can look at.

## ADDED Requirements

### Requirement: The project is started and proven
Before live testing, the program SHALL start the project with the commands of the plan and wait until it answers as the plan says. It MUST stop it again afterward.

#### Scenario: A web app
- **WHEN** the plan names a start command and an address
- **THEN** the session gets the address only after it answered, and the port is free after the test

#### Scenario: It does not start
- **WHEN** the project does not answer in the planned time
- **THEN** this counts as a failed check, with the last output of the start command

#### Scenario: The port is taken
- **WHEN** another program uses the port
- **THEN** the program names the port and the other program, does not stop it, and uses another port when the plan allows it

### Requirement: Web pages are used in a real browser
For a change with web pages, the builder and the reviewer SHALL use it in a real browser at the sizes that the plan names, with the main path and awkward ones.

#### Scenario: A button that does nothing
- **WHEN** a button passes its unit test but does nothing in the browser
- **THEN** the review reports it as a serious problem, with a picture and the steps

### Requirement: Commands and services are used for real
For a change without pages, the session SHALL use the finished program or service itself, with input that is not from the tests.

#### Scenario: A command-line program
- **WHEN** a change adds a command
- **THEN** the reviewer runs the built program with right, wrong and empty input, and the record has the commands and their output

### Requirement: Evidence is kept
For each change, the program SHALL keep what was done live: the steps, as whom, the result, and pictures for pages. The files MUST exist and be newer than the build of the change.

#### Scenario: Claimed but not done
- **WHEN** a session says that it used the app, but there are no new pictures or commands in its log
- **THEN** live testing counts as not done, and the session is asked again

### Requirement: Each picture says what it shows
For each picture, the program SHALL keep a caption in plain words, the page or scenario, the size, the theme, the time and the version of the change. A picture from before the last repair MUST say so.

#### Scenario: Looking for one page
- **WHEN** a change has two hundred pictures, and a person looks for one page at phone size
- **THEN** they find it by page and size, without opening files one by one

#### Scenario: Taken before a repair
- **WHEN** the change was repaired after a picture was taken
- **THEN** the picture is shown as "from before the last repair" and not as the present state

### Requirement: Chosen pictures show the result
Each finished change with pages SHALL have one to six chosen pictures of what it adds. The program MUST take them itself from the finished version, after the last check.

#### Scenario: A change is finished
- **WHEN** the last check of a change has passed
- **THEN** the program repeats the kept steps and takes the chosen pictures again, at the sizes that the plan names

#### Scenario: The steps no longer work
- **WHEN** the steps to a chosen picture do not lead to its page any more
- **THEN** the earlier picture stays with its time and "from before the last repair", and the record names the step that failed

#### Scenario: A change without pages
- **WHEN** a change adds only a command
- **THEN** up to six chosen commands with their output take the place of the pictures

### Requirement: Pictures hold no secrets
The program SHALL NOT take a picture of a page that shows a value which the plan lists as secret. Live tests MUST use test people only.

#### Scenario: A key on a page
- **WHEN** a settings page shows such a value
- **THEN** no picture is taken, and the record says which page and why, without the value

### Requirement: What was not tested is said
Every scenario that cannot be tested on this computer SHALL be listed with the reason and with what a person has to do. Only the approved plan can excuse a scenario.

#### Scenario: A real phone is needed
- **WHEN** a scenario needs a real phone, and the approved plan lists it
- **THEN** the change can be finished, and the scenario is shown under "Needs you" and never as tested

#### Scenario: A session makes an excuse
- **WHEN** a session says that a scenario cannot be tested, and the plan does not list it
- **THEN** the scenario counts as not tested, and the change is not finished

### Requirement: The whole project is checked at the end
After the last change, a new session SHALL use the whole project across all finished changes, and all checks MUST run once more.

#### Scenario: Two features disagree
- **WHEN** two finished changes show different numbers for the same thing
- **THEN** the last check reports it, it is repaired with a test, and the report names it

#### Scenario: Some changes are stuck
- **WHEN** not every change is finished
- **THEN** the finished ones are still checked together, and the report names what was left out
