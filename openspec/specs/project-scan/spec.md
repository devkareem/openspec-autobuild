# project-scan Specification

## Purpose

Tells a person or a program which OpenSpec changes of a project are not finished, and which of them can be built now.

## Requirements

### Requirement: Unfinished changes are listed
The scan SHALL list every change that is not archived, with its name, the number of finished and planned tasks, and one state.

#### Scenario: Several changes
- **WHEN** a project has three unfinished changes and two archived ones
- **THEN** the scan lists the three with their tasks and state, and leaves the archived ones out

#### Scenario: Nothing left
- **WHEN** every change is archived
- **THEN** the scan says that nothing is left to build, and ends without an error

### Requirement: Readiness is explained
The scan SHALL give each change one of these states: ready, started, built but not proven, or not ready. For a change that is not ready it MUST name each reason and what to do next.

#### Scenario: A change without tasks
- **WHEN** a change has a proposal but no tasks
- **THEN** its state is "not ready", with the missing file and the OpenSpec command that writes it

#### Scenario: An invalid change
- **WHEN** strict validation of OpenSpec finds an error in a change
- **THEN** its state is "not ready", and the error is shown in the words of OpenSpec

#### Scenario: Every task is ticked
- **WHEN** all tasks of an unarchived change are ticked
- **THEN** its state is "built but not proven", because ticks are claims

### Requirement: A scan changes nothing
The scan SHALL NOT change a file of the project, its Git state or a running program.

#### Scenario: Scan with unsaved work
- **WHEN** a person scans a project with files that are not committed
- **THEN** every file and the Git state are the same as before

### Requirement: Missing basics are named
The program SHALL stop with one plain sentence and the next step when the project cannot be scanned.

#### Scenario: No OpenSpec in the project
- **WHEN** the folder and its parents have no OpenSpec root
- **THEN** the program says so, names the folder it looked in, and gives the command that sets OpenSpec up

#### Scenario: OpenSpec is not installed or too old
- **WHEN** the OpenSpec command is missing or older than the oldest supported version
- **THEN** the program names the version it found and the one it needs

#### Scenario: Not a Git repository
- **WHEN** the project is not in a Git repository, or has no commit yet
- **THEN** the program says that a build needs one and why

### Requirement: The answer can be read by programs
The scan SHALL give the same content as JSON on request, and only JSON on the standard output.

#### Scenario: JSON for an agent
- **WHEN** an agent runs the scan with `--json`
- **THEN** the output is valid JSON with a version number, the changes, their states and reasons
