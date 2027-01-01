## ADDED Requirements

### Requirement: Publishing follows the checks
The website SHALL be published by itself when a change on the main branch passed all checks. A failed check MUST leave the present website as it is.

#### Scenario: A mistake in a page
- **WHEN** a change with a broken link reaches the main branch
- **THEN** nothing is published, and the failed check names the link

#### Scenario: Looking at it before
- **WHEN** a person proposes a change of the website
- **THEN** the finished pages can be downloaded and looked at before it is accepted

#### Scenario: A new address
- **WHEN** the owner moves the website to an address of their own
- **THEN** one setting is changed, and every link still works
