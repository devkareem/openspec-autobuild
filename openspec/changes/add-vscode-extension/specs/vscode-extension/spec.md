## Purpose

Shows a run where a person already works, and opens its files, comparisons and branch with one click.

## ADDED Requirements

### Requirement: The status bar shows the run
While a project with a run is open, the extension SHALL show in the status bar if the run is working, what it builds, and how many changes are finished. The words MUST be the same as in `status`.

#### Scenario: In the middle of a run
- **WHEN** the fifth of nine changes is being built
- **THEN** the status bar says so in a few words, and a click opens the side panel

#### Scenario: After a restart of the editor
- **WHEN** a person closes the editor and opens the project again while the run goes on
- **THEN** the present state is there without any step of theirs

#### Scenario: A project without a run
- **WHEN** a project has no plan and no run
- **THEN** the extension shows nothing

### Requirement: The editor says when a run needs you
The extension SHALL show one message when a run needs the person, has ended or has crashed. The same event MUST NOT be shown twice.

#### Scenario: A question
- **WHEN** a run waits for something that only the person can do
- **THEN** a message names it and leads to its place in the side panel

#### Scenario: It happened while the editor was closed
- **WHEN** a run ended during the night, and the person opens the editor in the morning
- **THEN** one message says how it ended

#### Scenario: Two windows
- **WHEN** the same project is open in two windows
- **THEN** the message appears once

### Requirement: The side panel shows the dashboard
The side panel SHALL show the page of the dashboard, with the same content and the same buttons. It MUST be usable with the keyboard and a screen reader, and fit the light or dark theme of the editor.

#### Scenario: Stop from the panel
- **WHEN** a person stops the run in the panel
- **THEN** the same question comes as on the page in a browser, and both show that the run is stopping

#### Scenario: The dashboard cannot be shown
- **WHEN** the page does not answer
- **THEN** the panel says why, shows the state from `status`, and offers to open the page in the browser

### Requirement: Results open in the editor
For a finished change, the extension SHALL open its changed files, the comparison with the state before, and its evidence.

#### Scenario: What did this change do?
- **WHEN** a person chooses the comparison of a finished change
- **THEN** the editor shows all its files with the state before and after, and no file of the person is changed

### Requirement: The branch is switched only on request
The extension SHALL switch to the branch of the run only after the person asked for it. It MUST NOT do that while files are not committed.

#### Scenario: Work that is not committed
- **WHEN** a person wants to open the branch of the run and has uncommitted files
- **THEN** nothing is switched, and the extension names the files

### Requirement: The run does not need the editor
Closing the editor, or removing or updating the extension, MUST NOT change a run. Everything that a run needs from a person SHALL also be possible without the extension.

#### Scenario: The editor is closed
- **WHEN** a person closes the editor in the middle of a run
- **THEN** the run goes on, and `status` in a terminal says the same as before

### Requirement: Missing programs are explained
When the program is missing or too old for the extension, the extension SHALL say so once with the next step. It MUST NOT install or update anything by itself.

#### Scenario: Only the extension is installed
- **WHEN** a person installs the extension without the program
- **THEN** they read which command installs it, and the editor shows no error

### Requirement: Unknown projects start nothing
In a project that the person has not marked as trusted in the editor, the extension SHALL NOT start any program and MUST NOT read the plan.

#### Scenario: A project of somebody else
- **WHEN** a person opens a downloaded project in the restricted mode of the editor
- **THEN** the extension does nothing until they trust the project

### Requirement: The extension tells nobody
The extension SHALL NOT send anything away from the computer and MUST NOT load anything from the internet.

#### Scenario: Watching the network
- **WHEN** a person uses every part of the extension with the network view open
- **THEN** every request goes to the dashboard on this computer
