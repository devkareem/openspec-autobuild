## ADDED Requirements

### Requirement: Things have an amount
A person SHALL be able to say how many of a thing they need, from 1 to 99. Without an answer it is 1.

#### Scenario: More than one
- **WHEN** a person adds "Socks" with the amount 5
- **THEN** the list shows "5 × Socks"

#### Scenario: Only one
- **WHEN** a person adds "Map" and does not change the amount
- **THEN** the list shows "Map" without a number

#### Scenario: Not an amount
- **WHEN** the amount is 0, 100, 1.5 or a word
- **THEN** nothing is added, and the page says which amounts are possible

## MODIFIED Requirements

### Requirement: The page says how much is packed
The page SHALL say above the list how many pieces are packed and how many are on it. A thing with the amount 5 counts as five.

#### Scenario: Some are packed
- **WHEN** "5 × Socks" and "Map" are on the list and only the socks are packed
- **THEN** the page says "5 of 6 packed"

#### Scenario: Everything is packed
- **WHEN** all things on the list are packed
- **THEN** the page says "Everything is packed"

#### Scenario: Nothing to count
- **WHEN** nothing is on the list
- **THEN** the page has no such line
