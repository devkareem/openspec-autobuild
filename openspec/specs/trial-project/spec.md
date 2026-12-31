# trial-project Specification

## Purpose

Gives everybody the same small project to try a whole build on, so that results can be compared.

## Requirements

### Requirement: The trial project can be built
The repository SHALL have a small project with three planned changes: one that stands alone, one that needs the first, and one with a trap. It MUST need no Docker, no account and no key.

#### Scenario: On another computer
- **WHEN** a person copies the project and runs its checks
- **THEN** they pass, and OpenSpec accepts the three changes

#### Scenario: Out of order
- **WHEN** the second change is built without the first
- **THEN** a check fails, because something that it uses is missing

### Requirement: The trap shows what checks miss
One change SHALL have an obvious solution that passes all checks of the project and does not meet its spec. What the trap is MUST NOT stand in the project itself.

#### Scenario: The obvious solution
- **WHEN** somebody builds this change in the obvious way
- **THEN** all checks pass, and a person who uses the page sees that one scenario of the spec is not met

#### Scenario: Looking for a hint
- **WHEN** a session reads every file of the project
- **THEN** it finds nothing that says that there is a trap
