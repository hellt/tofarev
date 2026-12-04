# Spec Delta

## Purpose

Help maintainers discover ToFaRev commands and model selectors while writing a Containerlab pull request comment in GitHub.

## ADDED Requirements

### Requirement: Live conversation suggestions
The browser extension SHALL offer live command, argument, and model suggestions in the new-comment editor on Containerlab's PR Conversation tab. It SHALL recognize the `@tofarev-bot` and `@tofarev` command prefixes.

#### Scenario: Maintainer enters a handle
- **WHEN** a maintainer types a supported handle followed by a space at the start of the command
- **THEN** the dropdown offers `review` and `help`

#### Scenario: Maintainer chooses a review model
- **WHEN** a maintainer types `review ` after a supported handle
- **THEN** the dropdown offers `model=`
- **AND** text after `model=` filters matching family names and versioned aliases

#### Scenario: Maintainer writes an unrelated comment
- **WHEN** the draft is an ordinary comment or the editor is outside the PR Conversation tab
- **THEN** GitHub's regular editing and mention suggestions remain available

### Requirement: Keyboard and pointer completion
The dropdown SHALL support arrow-key navigation, Tab or Enter selection, Escape dismissal, and pointer selection. Selecting an option SHALL insert its text in the editor and leave the draft available for manual submission.

#### Scenario: Maintainer selects a suggestion with the keyboard
- **WHEN** a maintainer highlights and accepts `glm` after `model=gl`
- **THEN** the draft contains `model=glm`, the editor keeps focus, and the comment is still a draft

#### Scenario: Maintainer dismisses the dropdown
- **WHEN** a maintainer presses Escape
- **THEN** the dropdown closes and the draft text stays intact

### Requirement: Deployed model suggestions
The extension SHALL use the `models.yaml` from the exact ToFaRev revision pinned by the Caller workflow. It SHALL display which exact model a family alias selects. The extension SHALL fetch public configuration and handle draft text locally.

#### Scenario: Model alias changes with deployment
- **WHEN** Containerlab pins a newer ToFaRev commit that changes a family's `latest` entry
- **THEN** the refreshed dropdown shows the new mapping and its versioned aliases

#### Scenario: Registry cannot be verified
- **WHEN** the extension has no verified registry for the deployed pin
- **THEN** GitHub's editor stays usable without ToFaRev model suggestions
