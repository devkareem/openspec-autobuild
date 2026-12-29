## Purpose

Lets a person start, follow and stop a run from the coding agent they already use with OpenSpec.

## ADDED Requirements

### Requirement: The skill is where OpenSpec's skills are
The program SHALL put its skill next to each installed OpenSpec skill, in the project or for the whole computer, the same way as OpenSpec. It MUST NOT change files of OpenSpec.

#### Scenario: Two agents
- **WHEN** a project has OpenSpec skills for Claude Code and Codex
- **THEN** both get the skill, and `git status` shows only the new files

#### Scenario: An agent that is new in OpenSpec
- **WHEN** OpenSpec supports an agent that did not exist when this version was made
- **THEN** the skill is added for it too, without a new version

#### Scenario: No OpenSpec skills
- **WHEN** no OpenSpec skill is found
- **THEN** the program says so and gives the OpenSpec command that adds them

### Requirement: The skill leads to a started run
The skill SHALL lead the person through what is left, the questions, the plan and the approval, and then start the run. It MUST NOT approve anything for the person.

#### Scenario: From one command to a run
- **WHEN** a person calls the skill in a project with five ready changes
- **THEN** they see the five, answer the questions, see the plan, approve it, and get the address of the dashboard

#### Scenario: The agent tries to approve
- **WHEN** an agent starts a run without an answer of the person
- **THEN** the program refuses and says that a person has to approve the plan first

### Requirement: The run does not need the agent
A started run SHALL go on when the agent, its window or the terminal is closed.

#### Scenario: Closing the window
- **WHEN** the person closes their coding agent after the start
- **THEN** the run goes on, and the skill finds it again in a new session

### Requirement: The skill can report
The skill SHALL answer how far the run is, what it found, what it needs and how the result looks, in a few sentences from the data of the run. It MUST NOT send a picture to another place unless the person asks for that.

#### Scenario: How far is it
- **WHEN** a person asks for the state in a new session
- **THEN** the answer matches the dashboard, and names what needs them

#### Scenario: Is there a picture
- **WHEN** a person asks for pictures, and three changes are finished
- **THEN** the agent shows the chosen ones with their captions, or gives the address of the dashboard and the folder when it cannot show pictures

### Requirement: The skill comes and goes cleanly
Running `init` again SHALL update the skill. Removing it MUST delete only files that this program wrote and that the person did not change.

#### Scenario: OpenSpec was updated
- **WHEN** a person updates the skills of OpenSpec
- **THEN** the skill of autobuild is still there and works

#### Scenario: A changed skill
- **WHEN** a person edited the skill and runs `init` again
- **THEN** the program shows the difference and asks before it replaces the file

### Requirement: A missing builder is explained
When the person's own agent cannot build without a person, the program SHALL say so, and offer the builders that are installed.

#### Scenario: An agent without such a mode
- **WHEN** a person calls the skill in an agent that cannot run alone, and Claude Code is installed
- **THEN** the plan proposes Claude Code as the builder, and the person decides
