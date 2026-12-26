## Purpose

Makes sure that a person is asked once, before the start, for everything the run can foresee, so that it can go on alone afterward.

## ADDED Requirements

### Requirement: All changes are read for questions
Before the start, the program SHALL have every planned change read for open decisions, contradictions, and needed accounts, keys, files, devices and payments.

#### Scenario: A key for a map service
- **WHEN** the fifth change uses a map service that needs a key
- **THEN** the person is asked for it before the first change starts, and sees which change needs it

#### Scenario: Two specs disagree
- **WHEN** two requirements cannot both be true in one case
- **THEN** the person sees both, an example, and a recommendation for which one counts

### Requirement: Each question can be answered fast
Each question SHALL have a recommended answer with its reason, and say what happens without an answer. The person MUST be able to accept all recommendations at once.

#### Scenario: Little time
- **WHEN** a person accepts all recommendations
- **THEN** only the questions stay that no recommendation can answer, such as keys and commands that erase data

### Requirement: Answers are proven before the start
The program SHALL test each account, key, tool and service that the person gave with a harmless step, and show the result.

#### Scenario: A wrong key
- **WHEN** a key is refused by its service
- **THEN** the person learns it before the start, with the answer of the service and without the key itself

#### Scenario: A test that costs money
- **WHEN** a key cannot be tested without cost
- **THEN** the program does not test it, and shows it as "not proven"

### Requirement: Secrets stay out of the plan
The program SHALL NOT take a secret in a conversation or write it into the plan. It MUST name the file and the field where the person fills it in, and check only that it is there and works.

#### Scenario: Giving a key
- **WHEN** a change needs a key
- **THEN** the program names the ignored file and the field for it, and recommends a test key with few rights

#### Scenario: The file is not ignored
- **WHEN** the named file would be committed
- **THEN** the program says so and does not go on until it is ignored

### Requirement: A run can start with gaps
A person SHALL be able to start without answering everything. The program MUST show before the start which changes and scenarios cannot be finished or tested because of that.

#### Scenario: No phone at hand
- **WHEN** two scenarios need a real phone and the person has none
- **THEN** the plan excuses these two by name, and the run can start

#### Scenario: A change cannot be built at all
- **WHEN** a missing account makes a whole change impossible
- **THEN** the change and those that need it are shown as "waits for you", and the others are built

### Requirement: New questions do not stop the run
When a question comes up during a run, the session SHALL take the recommended or simplest answer that fits the specs, and record it. A step that only a person may take MUST NOT be taken.

#### Scenario: An unforeseen choice
- **WHEN** a session finds a detail that no document answers
- **THEN** it decides, the choice is in the record with its reason, and the run goes on

#### Scenario: An unforeseen account
- **WHEN** a session finds out that it needs an account that nobody has
- **THEN** it builds and tests what is possible without it, and the rest is listed under "Needs you"
