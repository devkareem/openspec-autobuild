## ADDED Requirements

### Requirement: The page says how much is packed
The page SHALL say above the list how many things are packed and how many are on it.

#### Scenario: Some are packed
- **WHEN** three things are on the list and one of them is packed
- **THEN** the page says "1 of 3 packed"

#### Scenario: Everything is packed
- **WHEN** all things on the list are packed
- **THEN** the page says "Everything is packed"

#### Scenario: Nothing to count
- **WHEN** nothing is on the list
- **THEN** the page has no such line
