# project-website Specification

## Purpose

Lets somebody who never heard of the program understand in a few minutes what it does, what it does to their computer, and if it is for them.

## Requirements

### Requirement: Documents have one source
The website SHALL show the documents of the repository from the same files. A link that leads nowhere MUST stop the build.

#### Scenario: A corrected sentence
- **WHEN** a sentence in `docs/` is corrected
- **THEN** the next build of the website has it, without a second edit

#### Scenario: A broken link
- **WHEN** a document names a page or a picture that is not there
- **THEN** the build stops, and names the document and the link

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
