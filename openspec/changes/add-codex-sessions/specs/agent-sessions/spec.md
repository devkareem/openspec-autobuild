## ADDED Requirements

### Requirement: Codex can run a session
The program SHALL run a session with Codex under the same rules as with Claude Code: its limits, its record, going on after a stop, and sessions that cannot edit. What Codex cannot do MUST be shown in the check before use.

#### Scenario: The same task with both
- **WHEN** the same small task is done once with Claude Code and once with Codex
- **THEN** both records have the same parts, and each names its agent and version

#### Scenario: Going on after a crash
- **WHEN** Codex ends in the middle of a task, or the computer is started again
- **THEN** the same session goes on, or a new one gets the task when Codex no longer knows it

#### Scenario: A usage limit of Codex
- **WHEN** Codex reports that its usage limit is reached
- **THEN** the program waits and goes on with the same session, and does not count it as a failure

#### Scenario: Something is not reported
- **WHEN** Codex does not say what a session cost
- **THEN** the record says that the cost is not known, and shows no number

### Requirement: Each agent is checked on its own
The check before use SHALL show each supported agent with its state. An agent that is missing MUST NOT stop the use of another one.

#### Scenario: Only one is installed
- **WHEN** Claude Code is ready and Codex is not installed
- **THEN** the program shows Claude Code as ready, says that Codex is missing, and names the page that explains how to install it

### Requirement: Advice of the maker is shown
When the maker of an agent advises against a way of signing in for such runs, the check before use SHALL show that advice with its source.

#### Scenario: Codex with a ChatGPT login
- **WHEN** Codex is signed in with a ChatGPT plan
- **THEN** the program shows what OpenAI recommends for automation, and the person decides
