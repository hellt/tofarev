# Spec Delta

## MODIFIED Requirements

### Requirement: Authorized command
ToFaRev SHALL accept newly created PR conversation comments in the configured repository from allowlisted human authors. The repository defaults to `srl-labs/containerlab`. The default allowlist is `hellt`, `flosch62`, and `kaelemc`, matched without letter-case sensitivity. A trimmed review command SHALL use `@tofarev-bot review`, `@tofarev review`, or `/tofarev review` with one optional same-line `model=` suffix. GitHub comment metadata and trusted configuration SHALL determine authorization before publication or paid inference.

#### Scenario: Allowed maintainer requests a review
- **WHEN** an allowed user posts `@tofarev-bot review` on an open PR in the configured repository
- **THEN** ToFaRev accepts a request associated with that repository, PR, and comment ID

#### Scenario: Allowed maintainer requests a specific model
- **WHEN** an allowed user posts `@tofarev review model=glm` on an open PR in the configured repository
- **THEN** ToFaRev records the validated selector with the request and passes it to model selection

#### Scenario: Existing slash command and selector syntax
- **WHEN** an allowed user posts `/tofarev review model="glm 5.3"` or an equivalent valid single-line command
- **THEN** ToFaRev accepts the review and passes the unquoted selector to model selection

#### Scenario: Unauthorized or unsupported input
- **WHEN** the author is unauthorized or the event concerns an issue, edited comment, diff-line comment, or another repository
- **THEN** ToFaRev ignores the event without performing inference or posting a bot response

#### Scenario: Publishing account appears as a user
- **WHEN** a comment comes from the configured publishing account
- **THEN** ToFaRev excludes it from admission even if GitHub reports the account as `User`

#### Scenario: Invalid command syntax
- **WHEN** a comment quotes or embeds the command, has additional lines, or supplies an invalid selector syntax
- **THEN** ToFaRev ignores the comment without performing inference or posting a bot response

#### Scenario: Trigger comment changes before preparation
- **WHEN** the persisted comment differs from the admitted author, PR, command, or model selection
- **THEN** ToFaRev stops before publishing or starting inference

#### Scenario: PR attempts to alter authorization
- **WHEN** a PR changes ownership files or bot configuration to add its author
- **THEN** authorization still uses the trusted allowlist and GitHub event metadata

### Requirement: Request lifecycle and idempotency
The system SHALL maintain one bot-owned status comment and at most one advisory GitHub review per accepted request ID. Reprocessing a completed or partial request SHALL reuse its report without another inference run. A new command comment SHALL create a new request even for the same PR revision.

#### Scenario: Repeated event or workflow rerun
- **WHEN** an event for an already completed or partial request is processed again
- **THEN** the existing result is retained without a duplicate comment, inline review, or model invocation

#### Scenario: Recovering an interrupted request
- **WHEN** the workflow is retried after an incomplete request
- **THEN** it reuses the status comment and retains the recorded revision and exact model ID when available
- **AND** only one execution for that request proceeds at a time

#### Scenario: Inline review posted before the status update
- **WHEN** a retry finds a GitHub review from the verified publishing account for the same request and reviewed commit
- **THEN** it reuses that review and links it in the final status comment

#### Scenario: App-owned status exists during account migration
- **WHEN** the new Bot workflow receives a request already recorded by the trusted legacy App
- **THEN** it preserves that status comment and identifies the original workflow for recovery of an incomplete request

### Requirement: Visible terminal state
Accepted requests SHALL end in a completed, partial, or failed state within configured execution limits. When GitHub publication is available, the status comment SHALL reflect that state and link to the workflow run. A failure to publish the final status comment SHALL fail the workflow visibly without exposing credentials.

#### Scenario: Inference fails
- **WHEN** the model is unavailable, authentication fails, or the execution limit is reached without a usable result
- **THEN** ToFaRev reports failure rather than claiming that no issues were found

#### Scenario: GitHub cannot receive the result
- **WHEN** status publication fails after bounded retries
- **THEN** the workflow fails with a sanitized diagnostic and does not claim successful publication

## ADDED Requirements

### Requirement: Command help
ToFaRev SHALL answer `@tofarev-bot help` and `@tofarev help` for an authorized author with usage and model aliases from the deployed `models.yaml`.

#### Scenario: Maintainer asks for help
- **WHEN** an authorized maintainer posts `@tofarev-bot help` in the PR conversation
- **THEN** the response lists supported review syntax, model families, and versioned aliases
- **AND** ToFaRev skips source preparation and inference
