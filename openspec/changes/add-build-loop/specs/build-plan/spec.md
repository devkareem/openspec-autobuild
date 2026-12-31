## ADDED Requirements

### Requirement: A plan can grow during a run
A person SHALL be able to add changes and answers while a run works. The run MUST take them in only after a new approval, and only between two changes.

#### Scenario: A new change
- **WHEN** a person adds a change and approves the new plan while the fifth change is being built
- **THEN** the fifth is finished undisturbed, and the new one is built in its place among those that are left

#### Scenario: Not approved yet
- **WHEN** the plan was edited and nobody has approved it
- **THEN** the run goes on with the plan that it was started with, and says that a newer one waits
