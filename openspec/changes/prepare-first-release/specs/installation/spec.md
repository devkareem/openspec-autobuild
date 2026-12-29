## Purpose

Gets the program onto a computer and off it again without surprises, and tells a person if their computer is ready for a run.

## ADDED Requirements

### Requirement: One command installs it
The program SHALL install with one command of a common package manager on Windows, macOS and Linux, with the same Node version that OpenSpec needs.

#### Scenario: A fresh computer
- **WHEN** a person with Node and OpenSpec installs the package and runs it in their project
- **THEN** the first screen shows what is left to build, without another setup step

#### Scenario: Node is too old
- **WHEN** the installed Node is older than the needed one
- **THEN** the program says which version it needs, instead of a technical error

### Requirement: The computer can be checked
The program SHALL check on request if the computer is ready for a run: Git, OpenSpec, builder, sign-in, sandbox, browser, free disk space and sleep settings.

#### Scenario: Two things are missing
- **WHEN** no builder is signed in and only a little disk space is free
- **THEN** the check names both, says which one stops a run, and gives the next step for each

### Requirement: Nothing is sent to the makers
The program SHALL NOT send anything about the person, the project or a run to its makers, also not after an error.

#### Scenario: Watching the network
- **WHEN** a run is done with the scripted agent and no connection to the internet
- **THEN** it works the same, and no call to an outside address was tried

### Requirement: An update does not break a run
A run that was started with an older version SHALL either go on after an update, or say clearly that it needs the older one. Its work MUST stay.

#### Scenario: Update in the middle
- **WHEN** a person updates the program while a run is paused
- **THEN** the run goes on, or names the version it needs, and nothing is lost

#### Scenario: Update while it works
- **WHEN** a person updates the program while a change is being built
- **THEN** the run finishes this change with the old version, and uses the new one from the next change on

### Requirement: It can be removed completely
The program SHALL list every folder that it uses, and remove skills, copies and records on request.

#### Scenario: Removing it
- **WHEN** a person removes everything
- **THEN** only the plan file and the branches in their repositories stay, and the program says so
