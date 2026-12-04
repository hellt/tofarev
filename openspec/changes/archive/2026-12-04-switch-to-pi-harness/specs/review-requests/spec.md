# Spec Delta

## MODIFIED Requirements

### Requirement: Authorized command
ToFaRev SHALL accept newly created PR conversation comments in the configured repository from allowlisted human authors. The repository defaults to `srl-labs/containerlab`. The default allowlist is `hellt`, `flosch62`, and `kaelemc`, matched without letter-case sensitivity. The trimmed comment SHALL be `/tofarev review` with an optional same-line `model=` suffix containing a valid selector. GitHub comment metadata and trusted configuration SHALL determine authorization before publication or paid inference.

#### Scenario: Allowed maintainer requests a review
- **WHEN** an allowed user posts `/tofarev review` on an open PR in the configured repository
- **THEN** ToFaRev accepts a request associated with that repository, PR, and comment ID

#### Scenario: Allowed maintainer requests a specific model
- **WHEN** an allowed user posts `/tofarev review model=glm 5.3` on an open PR in the configured repository
- **THEN** ToFaRev records the validated selector with the request and passes it to model selection

#### Scenario: Unauthorized or unsupported input
- **WHEN** the author is unauthorized or the event concerns an issue, edited comment, diff-line comment, or another repository
- **THEN** ToFaRev ignores the event without performing inference or posting a bot response

#### Scenario: Invalid command syntax
- **WHEN** a comment quotes or embeds the command, has additional lines, or supplies an invalid selector
- **THEN** ToFaRev ignores the comment without performing inference or posting a bot response

#### Scenario: PR attempts to alter authorization
- **WHEN** a PR changes ownership files or bot configuration to add its author
- **THEN** authorization still uses the trusted allowlist and GitHub event metadata
