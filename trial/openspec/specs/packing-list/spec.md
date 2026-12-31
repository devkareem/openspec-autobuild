# packing-list Specification

## Purpose

Shows on one page what to take on a trip, and what is already in the bag.

## Requirements

### Requirement: Things can be added
A person SHALL be able to add a thing to the list by its name. The page MUST show the name as it was written.

#### Scenario: A new thing
- **WHEN** a person writes "Socks" and presses "Add"
- **THEN** the list shows "Socks", and it is not packed

#### Scenario: No name
- **WHEN** a person presses "Add" and wrote only spaces
- **THEN** nothing is added, and the page says what is missing

#### Scenario: Signs of HTML
- **WHEN** a person adds a thing that is called `<b>Rope</b> & "hooks"`
- **THEN** the list shows exactly this text

### Requirement: Packed things have a tick
A person SHALL be able to tick what is packed, for as many things at once as they like. The ticks count when the person presses "Save".

#### Scenario: Several ticks
- **WHEN** a person ticks two of three things and presses "Save"
- **THEN** these two are packed when the page is opened again, and the third is not

#### Scenario: Unpacked again
- **WHEN** a person takes the only tick away and presses "Save"
- **THEN** nothing is packed
