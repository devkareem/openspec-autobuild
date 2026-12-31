## ADDED Requirements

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

### Requirement: The whole project is checked at the end
After the last change, a new session SHALL use the whole project across all finished changes, and all checks MUST run once more.

#### Scenario: Two features disagree
- **WHEN** two finished changes show different numbers for the same thing
- **THEN** the last check reports it, it is repaired with a test, and the report names it

#### Scenario: Some changes are stuck
- **WHEN** not every change is finished
- **THEN** the finished ones are still checked together, and the report names what was left out
