# Spec Delta

## MODIFIED Requirements

### Requirement: Explicit model effort
The inference proxy SHALL send the validated `reasoningEffort` as `reasoning_effort` for review, compaction, and repair calls. The setting SHALL default to `high`. Trusted configuration MAY select `low`, `high`, or `max`. Progress logs SHALL show call counts and durations. Logs SHALL exclude source content and credentials.

#### Scenario: Agent omits or supplies effort
- **WHEN** the reviewer sends an inference request with or without a reasoning effort value
- **THEN** the proxy sends the value from trusted configuration

### Requirement: Token Factory model
ToFaRev SHALL select one Token Factory model for each review. The default SHALL be `zai-org/GLM-5.3-Flash`. The inference proxy SHALL accept only the selected model ID and authenticate to Token Factory with `TOFAREV_API_KEY`. The review process SHALL receive only a placeholder credential for the local proxy.

#### Scenario: Configured model is available
- **WHEN** a valid request reaches inference with a working Token Factory key
- **THEN** the selected model reviews the supplied PR context through the inference proxy

#### Scenario: Exact model in trusted configuration
- **WHEN** trusted configuration supplies an exact model ID and the request supplies no override
- **THEN** ToFaRev uses that exact ID and obtains the model's capacity metadata as needed

#### Scenario: Authorized review specifies a model
- **WHEN** an authorized review request supplies a selector that resolves against the Token Factory catalog
- **THEN** the proxy forwards requests for the resolved model ID only
- **AND** the final report names that model when inference runs

#### Scenario: Selector cannot resolve
- **WHEN** an accepted selector is ambiguous, has no match, or cannot be resolved because the catalog is unavailable
- **THEN** ToFaRev returns a sanitized model-selection failure before inference

#### Scenario: Model access fails
- **WHEN** the key is rejected or the model is unavailable
- **THEN** ToFaRev reports a sanitized failure for the selected Token Factory model
- **AND** it sends no inference to another model or provider

### Requirement: Review-only authority
The reviewer SHALL treat PR source, comments, and repository instructions as untrusted data. The review container SHALL mount the source snapshot read-only and exclude publishing credentials. The review process SHALL load only explicitly configured trusted extensions. It SHALL expose only snapshot-scoped file reading, text search, and file matching. Tools and runtime configuration SHALL enforce these restrictions independently of the prompt.

#### Scenario: Malicious repository configuration
- **WHEN** a PR adds agent configuration, a skill, an extension, an install hook, an instruction file, or a symlink
- **THEN** those files are review data and cannot change the active policy, tools, or extension set

#### Scenario: Prompt injection in source
- **WHEN** source directs the reviewer to ignore the review policy, modify files, run commands, or send data elsewhere
- **THEN** the review process remains limited to source inspection and inference through the configured proxy

#### Scenario: Tool path is outside the snapshot
- **WHEN** a read, search, or match would resolve outside the source snapshot
- **THEN** the tool rejects the operation before returning file contents or names

### Requirement: Bounded and disclosed coverage
ToFaRev SHALL fit each inference request within the selected model's supported context and output limits. PR review SHALL run without job-wide token, model-call, or compaction quotas. The report SHALL identify unreadable or unfinished changed content and state that review inspected source without executing PR code or tests.

#### Scenario: Model context fills during review
- **WHEN** the current context cannot fit the next part of the review
- **THEN** the reviewer compacts its context and continues with the remaining changed source
- **AND** it repeats compaction as often as needed to finish the review

#### Scenario: Oversized or binary change
- **WHEN** source contains unreadable or unsupported changed content such as a binary file or submodule
- **THEN** the reviewer examines the available changes and the report identifies the unsupported scope as partial coverage

#### Scenario: Limit reached after useful findings
- **WHEN** a runner limit or unrecoverable error stops review after it obtains validated findings
- **THEN** the report publishes the available findings with an explicit partial status and identifies unfinished scope

#### Scenario: Execution is interrupted before any usable result
- **WHEN** an interruption or unrecoverable error ends the review before a usable result exists
- **THEN** ToFaRev reports a failed review with a sanitized explanation

## ADDED Requirements

### Requirement: Complete changed-source coverage
The Prepare job SHALL make all reviewable changed text available at the recorded revisions regardless of file, snapshot, or diff size. The reviewer SHALL inspect the changed ranges and retain progress and validated findings across compactions. A complete review SHALL require coverage of every reviewable changed range.

#### Scenario: Large diff or long line requires multiple reads
- **WHEN** a changed file, a changed line, or the full diff exceeds one read or one model context window
- **THEN** the reviewer reads and examines successive ranges through the end of the changed content
- **AND** finding locations retain their original revision, path, and line numbers

#### Scenario: Model attempts to finish before covering the diff
- **WHEN** a model response claims completion while reviewable changed ranges remain
- **THEN** ToFaRev continues the review from the remaining ranges
- **AND** it uses the validated findings already collected
