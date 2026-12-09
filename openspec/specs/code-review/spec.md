# code-review Specification

## Purpose

Produce evidence-backed reviews of Containerlab pull requests using Nebius Token Factory while preserving the boundary between untrusted source and trusted review execution.

## Requirements

### Requirement: Explicit model effort
The inference proxy SHALL send the validated `reasoningEffort` as `reasoning_effort` for review, compaction, and repair calls. The setting SHALL default to `high`. Trusted configuration MAY select `low`, `high`, or `max`. Progress logs SHALL show call counts and durations. Logs SHALL exclude source content and credentials.

#### Scenario: Agent omits or supplies effort
- **WHEN** the reviewer sends an inference request with or without a reasoning effort value
- **THEN** the proxy sends the value from trusted configuration

### Requirement: Patient provider retries
The inference proxy SHALL retry HTTP 408, 429 and 5xx replies and dropped connections for one model call. Waits SHALL start at 1 second, double to at most 30 seconds, and honor `Retry-After` up to 120 seconds. Retries SHALL stop after 10 minutes, on abort, or on any other status. Progress logs SHALL record each failed attempt's status and the next wait. Logs SHALL exclude source content and credentials.

#### Scenario: Token Factory is busy
- **WHEN** Token Factory replies 429 or 5xx to a model call
- **THEN** the proxy waits and retries the same request for up to 10 minutes before it reports a failed model request

#### Scenario: Retry-After header
- **WHEN** a retried reply carries a valid `Retry-After` value
- **THEN** the proxy waits at least that long, up to 120 seconds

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

### Requirement: Source-aware review
The reviewer SHALL inspect the PR change and relevant surrounding code, including callers, tests, or documentation needed to assess suspected regressions. Reported findings SHALL be attributable to the proposed change and supported by an identifiable source location and concrete reasoning.

#### Scenario: Finding needs surrounding context
- **WHEN** a changed function appears incorrect but its callers or tests determine its behavior
- **THEN** the reviewer can inspect that context before deciding whether to report the finding

#### Scenario: Unsupported suspicion
- **WHEN** a suspected issue lacks a demonstrable failure condition or sufficient evidence
- **THEN** it is omitted as a finding or described explicitly as an uncertainty in coverage notes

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

### Requirement: Containerlab system prompt
Every review SHALL use a versioned system prompt identifying Containerlab as a CLI for deploying container-powered network topologies. It SHALL explicitly cover correctness, clarity, performance, repository rules, documentation, schema consistency, duplication, and unnecessary abstraction. PR-specific material SHALL remain separate from the system instructions.

#### Scenario: Review starts
- **WHEN** the model receives its first review request
- **THEN** the Containerlab review policy is present in its system instructions and the report metadata can identify the policy version used

### Requirement: Repository review standards
The reviewer SHALL assess relevant changes against the supplied Karpathy and Ponytail rules from the recorded target-base revision. Rule changes in the PR SHALL be reviewed as changes without replacing the active rubric. Missing rules SHALL be disclosed as a coverage limitation; repository standards SHALL NOT expand tool authority or replace the output contract.

#### Scenario: Existing helper is duplicated
- **WHEN** the PR adds logic already provided by a suitable repository helper
- **THEN** the reviewer checks the helper's semantics and identifies an actionable reuse opportunity when behavior can be preserved

#### Scenario: PR weakens review rules
- **WHEN** the PR edits a rule to suppress a finding category
- **THEN** the review continues using the recorded target-base rule and treats the proposed rule edit as review data

### Requirement: Documentation and schema consistency
The reviewer SHALL check documentation and examples for added, changed, deprecated, or removed user-visible behavior. For changes represented by `schemas/clab.schema.json`, it SHALL check agreement between implementation and schema, including fields, types, defaults, requiredness, enums, and constraints. API changes outside that schema's domain SHALL NOT trigger a demand for an unrelated schema edit.

#### Scenario: New topology property lacks a schema definition
- **WHEN** implementation adds a supported topology property but the corresponding schema entry is missing
- **THEN** the review reports the mismatch with the changed implementation location and required schema correction

#### Scenario: Removed behavior remains documented
- **WHEN** the PR removes user-visible behavior while relevant documentation or examples still recommend it
- **THEN** the review reports the stale guidance and explains the user impact

#### Scenario: Internal API refactor
- **WHEN** a Go API changes without altering the topology configuration contract
- **THEN** the reviewer checks relevant compatibility and documentation but does not require an unrelated topology-schema edit

### Requirement: Calibrated simplicity and performance findings
The reviewer SHALL flag actionable duplication, unnecessary abstraction, and inefficient execution with source-backed reasoning. Performance findings SHALL identify the operation, triggering scale or path, and expected cost. It SHALL distinguish measured evidence from static inference, respect documented tradeoffs, and avoid fixes whose complexity exceeds the demonstrated benefit.

#### Scenario: Repeated expensive operation
- **WHEN** a PR repeats an expensive runtime call inside a per-node loop
- **THEN** a finding identifies the loop, repeated operation, relevant scale, and a simpler correction without inventing benchmark results

#### Scenario: Deliberate bounded simplification
- **WHEN** code documents a `ponytail:` ceiling and the reviewed use remains within it
- **THEN** the reviewer evaluates that tradeoff and does not flag it solely because a more elaborate implementation exists

#### Scenario: Shared root cause
- **WHEN** several symptoms stem from the same introduced defect
- **THEN** the review consolidates them into one finding with the relevant affected locations instead of inflating the report

### Requirement: Structured validated findings
Each finding SHALL contain a priority from P0 through P4, title, source revision/path/line range, problem and triggering conditions, impact, and suggested correction. The system SHALL validate structure and source locations before publication and SHALL NOT publish fabricated links or unsupported priority values.

#### Scenario: Invalid finding location
- **WHEN** a model result references a nonexistent file or out-of-range line
- **THEN** that finding is excluded or corrected through a bounded repair attempt, and the report discloses any resulting incompleteness

#### Scenario: No supported findings
- **WHEN** review completes successfully and produces no supported findings
- **THEN** the result states that no actionable findings were found within the reported coverage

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
