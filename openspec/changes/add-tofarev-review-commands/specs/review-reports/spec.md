# Spec Delta

## MODIFIED Requirements

### Requirement: Branded publication
Reports SHALL be posted using the dedicated `tofarev` GitHub account, configured with a custom Nebius logo avatar. The publishing identity SHALL match the configured numeric GitHub user ID.

#### Scenario: Configured installation publishes a report
- **WHEN** a review is ready for publication
- **THEN** ToFaRev updates the original status comment attributed to the configured bot account

#### Scenario: Credential belongs to another account
- **WHEN** GitHub identifies the publishing credential as another user
- **THEN** ToFaRev stops publication before posting or editing the status comment

## ADDED Requirements

### Requirement: Single conversation report

ToFaRev SHALL publish the TL;DR and findings in the bot-owned PR conversation comment for the request. The summary SHALL appear before the finding table. Findings SHALL carry validated links to the recorded head or merge base and retain their problem, trigger, impact, and suggested correction.

#### Scenario: Review has findings
- **WHEN** a result includes a summary and validated findings
- **THEN** the bot updates one conversation comment with the summary and source-linked findings

#### Scenario: Review has no findings
- **WHEN** a validated review summary accompanies an empty findings list
- **THEN** the conversation comment still explains the changes in prose

#### Scenario: Pull request revision changes before publication
- **WHEN** the current base or head differs from the recorded comparison
- **THEN** the conversation comment includes a stale notice and retains links to the recorded revisions
