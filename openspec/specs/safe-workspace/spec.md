# safe-workspace Specification

## Purpose

Lets a run work for days on a person's computer without touching their files, branches, other programs or accounts.

## Requirements

### Requirement: The run has its own copy
A run SHALL work in its own copy of the project outside of the project folder. The person's files, current branch, stashes and settings MUST stay as they are.

#### Scenario: The person goes on working
- **WHEN** a person edits and commits in their project during a run
- **THEN** the run does not notice it, and none of their files changes

#### Scenario: Work that is not committed
- **WHEN** the project has uncommitted files at the start
- **THEN** the program says that the run starts from the last commit, and names what is left out

### Requirement: Results come back as a branch
After each finished change, the program SHALL update one branch of the run in the person's repository. It MUST NOT change any other branch.

#### Scenario: Looking at a result early
- **WHEN** the first of five changes is finished
- **THEN** the person finds it on the branch of the run, while the other four are still being built

#### Scenario: The person is on that branch
- **WHEN** the person has checked out the branch of the run
- **THEN** the program leaves their files alone, and tells them how to get the new state

### Requirement: Damage to others is noticed
While a session runs, the program SHALL watch the containers and listening programs that do not belong to the run. When one stopped or was started again, the run MUST pause within a minute and tell the person.

#### Scenario: Containers of another project went down
- **WHEN** a container that does not belong to the run stops during a session
- **THEN** the run pauses, names the container and the time, and shows the last commands of the session

#### Scenario: Back after a minute
- **WHEN** such a container stops and is running again a minute later
- **THEN** the person learns this too, with both times, because its users were cut off

#### Scenario: Unstable before the run
- **WHEN** a container already restarted again and again before the run
- **THEN** it is named once at the start, and does not pause the run

#### Scenario: The person stopped it
- **WHEN** the person stopped that container on purpose
- **THEN** one command continues the run

### Requirement: Only agreed files and values are passed on
The program SHALL copy files that Git ignores, and pass on environment values, only when the person agreed to each of them by name.

#### Scenario: A project with a settings file
- **WHEN** the project needs a `.env` file that Git ignores
- **THEN** the person is asked for this file by name, and the copy gets it only after a yes

### Requirement: The copy can be removed
The program SHALL remove the copy of a run on request, and MUST refuse while it holds work that is not in the person's repository. It SHALL only remove a plain copy: one repository, nothing in progress in it, and nothing but commits that the person's repository has. In every other case it MUST keep the copy, name what it found, and say how the person deletes it by hand.

#### Scenario: Cleaning up
- **WHEN** a person cleans up after a finished run
- **THEN** the copy and its programs are gone, and the branch, the report and the logs stay

#### Scenario: More than a plain copy
- **WHEN** a session has made another repository in the copy, or the person's repository does not have the commit that the run began with
- **THEN** the copy stays, and the program names the reason and the folder to delete by hand
