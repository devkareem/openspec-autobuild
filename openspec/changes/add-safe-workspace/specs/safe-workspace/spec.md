## Purpose

Lets a run work for days on a person's computer without touching their files, branches, other programs or accounts.

## ADDED Requirements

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

### Requirement: Nothing leaves the computer
The program SHALL block pushing, publishing, deploying and creating things in outside services during a run, in more than one way.

#### Scenario: A session tries to push
- **WHEN** a session runs a push in any form
- **THEN** it fails, because the copy has no address to push to, and the attempt is shown in the record

### Requirement: The protection level is shown and chosen
Before the start, the program SHALL show which protection is available on this computer, what it prevents and what it does not. A run without a sandbox MUST need a separate yes.

#### Scenario: A sandbox is available
- **WHEN** the builder can lock its commands into the copy on this system
- **THEN** this level is chosen, and the program proves it with one forbidden write that fails

#### Scenario: Windows without a sandbox
- **WHEN** the builder has no sandbox on this system
- **THEN** the program says that rules reduce the danger but do not remove it, names the alternatives, and starts only after a yes

### Requirement: Only own programs are stopped
The program SHALL stop everything that a session started when that session ends, and nothing else. Sessions MUST NOT be able to stop programs by name or by port.

#### Scenario: A forgotten server
- **WHEN** a session ends and its web server is still running
- **THEN** the server is stopped, and the port is free again

#### Scenario: Another program with the same name
- **WHEN** the person runs a program with the same name as one that the session started
- **THEN** only the one of the session is stopped

#### Scenario: A time limit runs out
- **WHEN** a command of a session reaches its time limit and is ended
- **THEN** only this command and what it started end, and every other program goes on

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
The program SHALL remove the copy of a run on request, and MUST refuse while it holds work that is not in the person's repository.

#### Scenario: Cleaning up
- **WHEN** a person cleans up after a finished run
- **THEN** the copy and its programs are gone, and the branch, the report and the logs stay
