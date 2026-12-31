## ADDED Requirements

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
