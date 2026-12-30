# project-repository Specification

## Purpose

Gives the project a home on GitHub where every change is checked on three systems, without anything private getting there.

## Requirements

### Requirement: Nothing happens on GitHub without a yes
A repository, a setting or a first push SHALL be made only after the owner said yes to exactly that step. A new repository MUST be private.

#### Scenario: The first time
- **WHEN** the owner starts the script and no repository exists
- **THEN** it shows the account, the name, "private" and every setting, and makes them only after a yes

#### Scenario: Nobody is signed in
- **WHEN** the owner is not signed in to GitHub
- **THEN** the script names GitHub's own command for that, and does not ask for a password or key

### Requirement: Private things are found before a push
Before each push, all files, commit messages and the whole history SHALL be searched for private names, home folders, mail addresses and keys. A finding MUST stop the push.

#### Scenario: A name in an old commit
- **WHEN** a private name is in a file that was deleted three commits ago
- **THEN** the push stops, and the message names the commit, the file and what to do

#### Scenario: The list itself
- **WHEN** somebody looks through the repository
- **THEN** they find no list of private names, only the note where such a list is expected

#### Scenario: Who wrote it
- **WHEN** the first push is prepared
- **THEN** the owner sees which names and mail addresses the commits will show, and how to use another address

### Requirement: Every change is checked on three systems
Each proposed change SHALL run all checks on Windows, macOS and Linux. The result MUST be shown for each system.

#### Scenario: Works on one system only
- **WHEN** a test passes on Windows and fails on macOS
- **THEN** the proposed change is marked as failed, and the output of macOS can be read

#### Scenario: A system was not checked
- **WHEN** the free amount is used up and macOS did not run
- **THEN** this system is shown as not checked, and never as passed

### Requirement: The main branch stays whole
Changes SHALL reach the main branch only as a proposed change with all checks passed. Where GitHub's plan does not allow such a rule, this MUST be said.

#### Scenario: A direct push
- **WHEN** somebody pushes to the main branch directly
- **THEN** it is refused, and the message names the way that works

### Requirement: Settings can be compared
The settings of the repository SHALL be a file in the project. The script MUST show every difference before it changes one.

#### Scenario: Changed by hand
- **WHEN** a setting was changed on the website of GitHub
- **THEN** the script shows both values and asks which one counts

### Requirement: A visitor finds the way
The front page of the repository SHALL say in its first screen what the program does, what state it is in and how to start. Forms MUST ask for what is needed to help.

#### Scenario: Before the first release
- **WHEN** somebody opens the repository while nothing is released
- **THEN** the first lines say so

#### Scenario: Reporting a problem
- **WHEN** a person reports a problem
- **THEN** the form asks for the versions, the system and the builder, and reminds them to remove private things from logs and pictures

#### Scenario: A security problem
- **WHEN** a person finds a way to do harm with the program
- **THEN** they find a private way to report it, before the public form
