## ADDED Requirements

### Requirement: The page can be shown in an editor
The dashboard SHALL be usable inside of the side panel of an editor on this computer. Any other web page MUST NOT be able to show it as a part of itself.

#### Scenario: In the side panel
- **WHEN** the extension shows the page in its panel
- **THEN** state, pictures and buttons work as in a browser

#### Scenario: Another web page tries it
- **WHEN** a web page puts the address of the dashboard into a frame
- **THEN** the browser shows nothing of it, also when the page knows the secret address
