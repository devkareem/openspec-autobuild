# explainer-scenes Specification

## Purpose

Shows how a run works as 3D pictures, step by step, so that a person understands who does what, who checks it and what happens when something goes wrong.

## Requirements

### Requirement: The main scene tells a whole run
The main scene SHALL lead from planned changes to a branch that the person takes over, in at most ten steps. Each step MUST have a title, at most three sentences, and what changed.

#### Scenario: From start to end
- **WHEN** a visitor goes through all steps
- **THEN** they have seen the scan, the questions, the plan, the copy, a build, the checks, a review, a finished change and the dashboard, in this order

### Requirement: The scene shows what the text says
What a step tells SHALL be seen in the scene as a thing, a place or a movement. The objects of a step MUST stand out from the others.

#### Scenario: A failed check
- **WHEN** the step about checks is shown
- **THEN** the change stops at a closed gate and goes back to the session, with a sign that is not only a color, and the counter for repairs goes up

#### Scenario: A review
- **WHEN** the step about the review is shown
- **THEN** another session than the builder uses the running project and sends back a problem, and it cannot reach the files

### Requirement: Each step has a still picture
Each step SHALL exist as a still picture with its text. This MUST work without JavaScript and with a screen reader.

#### Scenario: With a screen reader
- **WHEN** a person goes through a scene with a screen reader
- **THEN** they hear title, text and what changed for each step, and no list of drawn parts

### Requirement: Scenes can be read on a phone
At 360 px width, a scene SHALL show the objects of the present step large enough to read their labels, with the text below.

#### Scenario: The step with the most objects
- **WHEN** the plan with all its changes is shown on a phone
- **THEN** no label is cut or covers another one, and the page does not scroll sideways

### Requirement: All drawings are our own
Every drawing, text and line of code of the scenes SHALL be made for this project or have a license that allows its use. The website MUST NOT look like a copy of another one.

#### Scenario: Asking for the source
- **WHEN** somebody asks where a drawing comes from
- **THEN** a file in `site/` names its origin and license

### Requirement: Each step names what it shows
Each step SHALL name the requirement of the program that it shows. A step whose requirement is only planned MUST say so, and an example number MUST NOT look like a result.

#### Scenario: A requirement is gone
- **WHEN** a requirement is renamed or removed, and a step still names it
- **THEN** the checks of the website fail, and name the step and the requirement

#### Scenario: Not built yet
- **WHEN** a step shows something that the program cannot do yet
- **THEN** the visitor reads that it is planned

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
