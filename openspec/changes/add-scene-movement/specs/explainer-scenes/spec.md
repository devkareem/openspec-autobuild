## ADDED Requirements

### Requirement: The visitor sets the pace
A scene SHALL have back, next, a choice of every step, replay and pause, also with keys. It MUST NOT go to the next step by itself.

#### Scenario: Going back
- **WHEN** a visitor goes from the eighth step back to the seventh
- **THEN** scene, text and counters are as they were at the seventh

#### Scenario: Pause
- **WHEN** a visitor pauses the scene
- **THEN** nothing moves until they go on, and the steps can still be changed

#### Scenario: Scrolling past
- **WHEN** a visitor scrolls over a scene with the wheel or a finger
- **THEN** the page scrolls on, and the scene does not hold it

### Requirement: Trouble and safety are shown too
There SHALL be scenes for a stuck change, for a wait at a usage limit, and for what a run cannot reach.

#### Scenario: A stuck change
- **WHEN** a visitor opens this scene
- **THEN** they see that the work is kept, that others go on, and that a new session tries again

#### Scenario: Outside of the wall
- **WHEN** a session tries to push, or a program of another project goes down
- **THEN** the scene shows that the push fails, and that the run stops and tells the person

### Requirement: Nobody needs the movement
The still pictures with their texts MUST be used when a person prefers reduced movement, has no JavaScript, or uses a screen reader.

#### Scenario: Reduced movement
- **WHEN** the system of the visitor asks for less movement
- **THEN** each step appears at once in its final state, and nothing travels
