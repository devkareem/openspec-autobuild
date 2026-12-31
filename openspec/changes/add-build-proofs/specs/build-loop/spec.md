## ADDED Requirements

### Requirement: Goalposts stay where they are
A session SHALL NOT be able to finish a change by changing what was asked. Changed specs, reworded or removed tasks, other changes, the plan and weakened checks MUST be put back or lead to a failed check.

#### Scenario: A reworded task
- **WHEN** a session changes the text of a task and ticks it
- **THEN** the check fails and names the task

#### Scenario: A skipped test
- **WHEN** a session marks a test as skipped, or lets only one test run
- **THEN** the check fails and names the file and line

#### Scenario: An open task
- **WHEN** a task is not ticked at the end
- **THEN** the change is not finished

### Requirement: Every scenario has a proven test
Every scenario of a change SHALL point to at least one test that exists and passed in the program's own run, or be on the list of things that the approved plan excuses.

#### Scenario: A scenario without a test
- **WHEN** a session built a scenario but wrote no test for it
- **THEN** the check fails and names the requirement and the scenario

#### Scenario: A test that did not run
- **WHEN** the session names a test for a scenario, and that test is not in the results
- **THEN** the scenario counts as not tested

### Requirement: A hidden second try is not a pass
The program SHALL notice when a test tool repeated a failed test by itself, and MUST NOT count the later pass alone.

#### Scenario: The test tool tried again by itself
- **WHEN** a test fails, and the test tool repeats it or starts again and then reports a pass
- **THEN** it counts as unreliable too, and the session gets the output of the failed try
