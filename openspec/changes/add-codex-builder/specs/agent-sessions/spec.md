## ADDED Requirements

### Requirement: The builder can be chosen
The plan SHALL name the builder, and the program MUST offer only those that are installed and passed the check before use.

#### Scenario: Both are installed
- **WHEN** Claude Code and Codex are both ready
- **THEN** the plan proposes one, names the other, and the person can change it

#### Scenario: The chosen one is gone
- **WHEN** the builder of a paused run is no longer installed
- **THEN** the run does not start, and says which agent is missing

### Requirement: All builders give the same guarantees
A run with any builder SHALL keep the same limits, records, locks and checks. What an agent cannot do MUST be shown before the start.

#### Scenario: The trial project with Codex
- **WHEN** the trial project is built with Codex
- **THEN** the same checks and reviews decide, and the report has the same parts as with Claude Code

### Requirement: Another agent can review
The plan SHALL allow a different agent for reviews than for building.

#### Scenario: Two agents
- **WHEN** the plan names Codex for building and Claude Code for reviews
- **THEN** each review is done by Claude Code, and the record names the agent of each session

### Requirement: Advice of the maker is shown
When the maker of an agent advises against a way of signing in for such runs, the program SHALL show that advice with its source before the start.

#### Scenario: Codex with a ChatGPT login
- **WHEN** Codex is signed in with a ChatGPT plan
- **THEN** the program shows what OpenAI recommends for automation, and the person decides
