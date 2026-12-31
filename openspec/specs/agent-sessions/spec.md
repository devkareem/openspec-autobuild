# agent-sessions Specification

## Purpose

Runs a coding agent without a person for as long as the work takes, through limits, crashes and restarts, and records what it did.

## Requirements

### Requirement: The builder is checked before use
Before a run starts, the program SHALL prove with one tiny session that the agent is installed, signed in and able to do what a run needs.

#### Scenario: Everything works
- **WHEN** the agent is installed and signed in
- **THEN** the program shows its name and version, and that it is ready

#### Scenario: Not signed in
- **WHEN** the agent answers that nobody is signed in
- **THEN** the program names the agent's own command for signing in, and does not ask for a password, key or code

#### Scenario: A needed ability is missing
- **WHEN** the installed version cannot continue a session or give a structured answer
- **THEN** the program names what is missing and the version that is needed

### Requirement: The person's own sign-in is used
The program SHALL start the agent as the person installed it, with the sign-in that the person made. It MUST NOT read, store, print or pass on that sign-in.

#### Scenario: An API key is set on the computer
- **WHEN** the person is signed in with a plan and an API key is also set in the terminal
- **THEN** the program says before the start which of the two will pay, and uses the one that the plan of the run names

### Requirement: A usage limit is waited out
When a session ends because of a usage limit or a busy service, the program SHALL wait and then continue the same session. The wait MUST NOT count as a failure.

#### Scenario: Limit in the middle of the work
- **WHEN** the agent reports a usage limit after an hour of work
- **THEN** the run shows that it is waiting and since when, tries again later, and continues the same session

#### Scenario: The limit is a used-up budget
- **WHEN** the agent reports that there is no money left on the account
- **THEN** the run pauses, says so under "Needs you", and goes on when the person continues it

### Requirement: A broken session is continued
When a session ends early for another reason, the program SHALL continue it, and start a new one with the same task when it cannot be continued. After four early ends in a row the step fails with the last reason.

#### Scenario: Crash
- **WHEN** the agent's process ends without a result
- **THEN** the program continues the session and tells it to look at the state of the work first

#### Scenario: The session is gone
- **WHEN** the agent no longer knows the session
- **THEN** a new session gets the original task and the hint that work has already begun

### Requirement: A silent session is stopped
The program SHALL stop a session that shows no sign of life for a set time, and then treat it as a broken one. Waiting for a usage limit is not silence.

#### Scenario: A session hangs
- **WHEN** a session gives no output for longer than the limit
- **THEN** the session and everything it started are stopped, and the session is continued

### Requirement: Every session is recorded
The program SHALL keep the complete output of each session and a readable line for each step. Secrets that the program knows MUST be replaced in both.

#### Scenario: Reading what happened
- **WHEN** a person looks at a run after it ended
- **THEN** they find each session with its purpose, start, end, reported cost and full log

#### Scenario: A key in the output
- **WHEN** a session prints a value that the plan lists as secret
- **THEN** the log shows a placeholder in its place

### Requirement: Read-only sessions cannot edit
The program SHALL be able to start a session that cannot change the project, and MUST verify afterward that nothing changed.

#### Scenario: A reviewer edits a file anyway
- **WHEN** a read-only session has changed a file through a command
- **THEN** the change is set aside, recorded, and not part of the result

### Requirement: Limits on time and money are kept
The program SHALL pause the run when the total time or the reported cost passes the limit that the person set.

#### Scenario: A continued session
- **WHEN** a session is continued three times, and the agent reports its whole cost each time
- **THEN** the total of the run has it once

#### Scenario: The money limit is reached
- **WHEN** the reported cost passes the limit during a session
- **THEN** no new session starts after it, and the run says what was reached and how to go on
