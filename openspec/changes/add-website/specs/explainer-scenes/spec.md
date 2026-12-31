## ADDED Requirements

### Requirement: Scenes match the program
Names of steps and states SHALL be the words of the program, and numbers MUST come from a recorded run.

#### Scenario: A word was changed
- **WHEN** a state gets another name in the program
- **THEN** the checks of the website fail until the scene has the new name

#### Scenario: A made-up number
- **WHEN** a counter shows a number that is not in the recorded run
- **THEN** the checks of the website fail
