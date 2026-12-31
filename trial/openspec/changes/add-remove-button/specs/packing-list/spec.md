## ADDED Requirements

### Requirement: Things can be removed
Each thing on the list SHALL have a button "Remove". It removes this thing and MUST NOT change any other.

#### Scenario: Not needed any more
- **WHEN** a person presses "Remove" next to a thing
- **THEN** this thing is gone, and all others are there as before, with their ticks

#### Scenario: Removed in another window
- **WHEN** a thing was removed in one window, and a person presses its "Remove" in another one
- **THEN** the page shows the list as it is now, without an error
