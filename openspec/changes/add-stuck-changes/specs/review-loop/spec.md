## ADDED Requirements

### Requirement: A stuck change does not stop the others
When a change is not finished within the limits, the program SHALL keep its work on a branch of its own, go back to the last good state, and go on with every change that does not need it.

#### Scenario: One change is stuck
- **WHEN** the fourth of six changes gets stuck, and only the sixth needs it
- **THEN** the fifth is built, the sixth waits, and the person sees why

### Requirement: A second try goes on with the work
A stuck change SHALL get one more try by a new session that starts from its kept work and all known problems. It comes at once when more than half of the unfinished changes wait for it, otherwise after the others, or when the person asks.

#### Scenario: The second try works
- **WHEN** the new session solves the problems
- **THEN** the change is finished, and the changes that waited for it are built in the planned order

#### Scenario: Most others wait for it
- **WHEN** a change gets stuck, and six of the seven others that are left need it
- **THEN** its second try starts before the seventh is built

#### Scenario: The kept work no longer fits
- **WHEN** the kept work conflicts with changes that were finished since
- **THEN** a session first brings both together, and only when the checks still fail after that is the change built again from the start. The record says which way was taken, and the kept work stays
