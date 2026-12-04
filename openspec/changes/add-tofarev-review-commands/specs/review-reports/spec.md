# Spec Delta

## MODIFIED Requirements

### Requirement: Branded publication
Reports SHALL be posted using the dedicated `tofarev-bot` GitHub account, configured with a custom Nebius logo avatar. The publishing identity SHALL match the configured numeric GitHub user ID. Any formal GitHub review SHALL use the advisory `COMMENT` event.

#### Scenario: Configured installation publishes a report
- **WHEN** a review is ready for publication
- **THEN** the PR receives a status comment and any eligible inline review attributed to the configured bot account

#### Scenario: Credential belongs to another account
- **WHEN** GitHub identifies the publishing credential as another user
- **THEN** ToFaRev stops publication before posting or editing comments or reviews

## ADDED Requirements

### Requirement: Advisory inline review
ToFaRev SHALL attach one native GitHub inline comment for each finding with a verified location in the reviewed PR diff. It SHALL submit those comments in one advisory review for the recorded head and link the review from the status comment. Each inline comment SHALL give the severity, trigger, impact, and suggested correction.

#### Scenario: Validated findings have diff anchors
- **WHEN** the Publish job verifies one or more finding locations in the recorded diff and GitHub accepts them
- **THEN** it publishes one `COMMENT` review with comments in Files changed at those locations

#### Scenario: Finding concerns removed code or a renamed file
- **WHEN** a validated location corresponds to a deletion or a rename in the diff
- **THEN** ToFaRev uses the verified GitHub diff path and side for that location

#### Scenario: Finding has only a source permalink
- **WHEN** a finding references verified source without a valid diff anchor
- **THEN** its full details remain in the conversation report with a link to the recorded revision

#### Scenario: Pull request revision changes before publication
- **WHEN** the current base or head differs from the recorded comparison
- **THEN** ToFaRev publishes the available findings in the status comment with a stale notice and stable source links
- **AND** it leaves the new diff without inline comments for that review

#### Scenario: GitHub rejects inline publication
- **WHEN** the Publish job cannot submit the inline review and can still update the status comment
- **THEN** ToFaRev publishes the validated findings and states that inline comments were unavailable

#### Scenario: Review has no anchorable findings
- **WHEN** the result is empty, the review fails before collecting findings, or all findings lack valid diff anchors
- **THEN** the status comment carries the available result without a separate empty review
