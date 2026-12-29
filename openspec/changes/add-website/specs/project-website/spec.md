## Purpose

Lets somebody who never heard of the program understand in a few minutes what it does, what it does to their computer, and if it is for them.

## ADDED Requirements

### Requirement: The first screen says what it is
The front page SHALL say in its first screen what the program does, for whom, and how to start, together with a real picture of it.

#### Scenario: A first visit
- **WHEN** a person who knows OpenSpec opens the page
- **THEN** they read in one sentence what it does, see the dashboard, and can copy the command that installs it

#### Scenario: On a phone
- **WHEN** the page is opened at 360 px width
- **THEN** sentence, picture and command are there without scrolling sideways

### Requirement: The page is honest
The website SHALL say what the program does not promise, what each protection level does not protect, and for whom it is not made. Numbers about its quality MUST come from our own written results, also the bad ones.

#### Scenario: A trial build that went badly
- **WHEN** docs/trials.md has a build in which a change got stuck
- **THEN** the page shows this result next to the good ones

#### Scenario: Something that is only planned
- **WHEN** a feature is not in the published version
- **THEN** it is missing on the page or marked as planned

### Requirement: Pictures show the real program
Pictures of the program SHALL come from a real run of the trial project. A picture of an older version MUST be named when the site is built.

#### Scenario: The dashboard changed
- **WHEN** the program has a newer version than a picture
- **THEN** the build lists the picture, and a release is not possible until it was looked at

### Requirement: Documents have one source
The website SHALL show the documents of the repository from the same files. A link that leads nowhere MUST stop the build.

#### Scenario: A corrected sentence
- **WHEN** a sentence in `docs/` is corrected on the main branch
- **THEN** the website has it after the next publishing, without a second edit

### Requirement: Visitors are not followed
The website SHALL NOT use trackers, cookies or files from other servers. It MUST say what GitHub itself records.

#### Scenario: Watching the network
- **WHEN** a person goes through all pages with the network view open
- **THEN** every request goes to the address of the website

### Requirement: Everybody can use the website
All pages SHALL work with keyboard and screen reader, in light and dark, from 360 px width up, and without JavaScript.

#### Scenario: Without JavaScript
- **WHEN** JavaScript is off
- **THEN** all texts, pictures and documents are there, and each scene is a list of steps

### Requirement: The front page is fast
On a middle-class phone with a slow connection, the first screen SHALL be readable within 2.5 seconds. Scenes MUST NOT delay it.

#### Scenario: A slow connection
- **WHEN** the front page is loaded as on a slow phone connection
- **THEN** sentence and command are readable in this time, and the scene follows when it is needed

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
