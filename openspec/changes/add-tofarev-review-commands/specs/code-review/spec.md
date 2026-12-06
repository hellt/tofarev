# Spec Delta

## MODIFIED Requirements

### Requirement: Token Factory model
ToFaRev SHALL select one Token Factory model for each review. A review without a model override or trusted default SHALL resolve `glm` from `models.glm.latest` in the deployed `models.yaml`. The inference proxy SHALL accept only the selected model ID and authenticate to Token Factory with `TOFAREV_API_KEY`. The review process SHALL receive only a placeholder credential for the local proxy.

#### Scenario: Configured model is available
- **WHEN** a valid request reaches inference with a working Token Factory key
- **THEN** the selected model reviews the supplied PR context through the inference proxy

#### Scenario: Bare command uses the default family
- **WHEN** a maintainer requests a review without `model=` and trusted configuration supplies no model
- **THEN** the request records the exact ID configured as `models.glm.latest` and uses it for inference

#### Scenario: Exact model in trusted configuration
- **WHEN** trusted configuration supplies an exact model ID and the request supplies no override
- **THEN** ToFaRev uses that exact ID and obtains the model's capacity metadata as needed

#### Scenario: Authorized review specifies a model
- **WHEN** an authorized request supplies a selector that resolves to an ID in the deployed `models.yaml`
- **THEN** ToFaRev checks live availability and tool support and uses capacity metadata for that ID
- **AND** the proxy forwards requests for that model ID only and the final report names it when inference runs

#### Scenario: Selector cannot resolve
- **WHEN** a syntactically valid selector is ambiguous or has no supported mapping
- **THEN** ToFaRev returns a sanitized model-selection failure and lists supported choices before inference

#### Scenario: Model access fails
- **WHEN** the key is rejected, the selected model is unavailable, or required model metadata cannot be verified
- **THEN** ToFaRev reports a sanitized failure for the selected Token Factory model
- **AND** it sends no inference to another model or provider

### Requirement: Containerlab system prompt
Every review SHALL use a versioned system prompt identifying Containerlab as a CLI for deploying container-powered network topologies. It SHALL explicitly cover correctness, clarity, performance, repository rules, documentation, schema consistency, duplication, and unnecessary abstraction. When relevant, it SHALL require investigation of state, ownership, upgrades, and cleanup across lifecycle commands. PR-specific material SHALL remain separate from the system instructions.

#### Scenario: Review starts
- **WHEN** the model receives its first review request
- **THEN** the Containerlab review policy is present in its system instructions and the report metadata can identify the policy version used

#### Scenario: Changed behavior affects persistent or shared state
- **WHEN** a PR changes resource state, ownership, or cleanup
- **THEN** the reviewer checks relevant `deploy`, `apply`, and `destroy` paths, existing installations, repeated operations, and shared or user-managed resources
- **AND** a reported defect identifies the triggering state and the impact attributable to the PR

### Requirement: Structured validated findings
Each finding SHALL contain a priority from P0 through P4, title, source revision/path/line range, problem and triggering conditions, impact, and suggested correction. The system SHALL validate structure and source locations before publication and SHALL NOT publish fabricated links or unsupported priority values. Pi SHALL return one structured result per reviewed diff range. ToFaRev SHALL render the readable reports from validated findings.

#### Scenario: Invalid finding location
- **WHEN** a model result references a nonexistent file or out-of-range line
- **THEN** that finding is excluded or corrected through a bounded repair attempt, and the report discloses any resulting incompleteness

#### Scenario: No supported findings
- **WHEN** review completes successfully and produces no supported findings
- **THEN** the result states that no actionable findings were found within the reported coverage

#### Scenario: Diff range yields validated results
- **WHEN** Pi returns the structured findings and coverage for a range
- **THEN** ToFaRev retains the validated result for report and session rendering

## ADDED Requirements

### Requirement: Prose PR summary

Pi SHALL summarize the changes in two or three short, factual sentences. The runner SHALL carry the summary forward across reviewed ranges and include it in the validated result independently of the findings list.

#### Scenario: Review covers several diff ranges
- **WHEN** Pi processes the next range
- **THEN** it receives the prior summary and updates it with evidence from the current range

#### Scenario: Review is interrupted after a usable result
- **WHEN** earlier analysis exists and review stops before every range is complete
- **THEN** the partial result retains the latest accepted summary and coverage notes

### Requirement: Grouped model mappings
The pinned ToFaRev revision SHALL supply `models.yaml` as the source for model families and version aliases. Each family under `models` SHALL contain `latest` and versioned aliases with exact Token Factory IDs as values. Each `latest` ID SHALL have a versioned entry in its family. Family and version selectors SHALL resolve without collisions.

#### Scenario: Maintainer selects a family
- **WHEN** a request uses `model=glm` and `models.glm.latest` is `zai-org/GLM-5.4`
- **THEN** the selected ID is `zai-org/GLM-5.4`

#### Scenario: Maintainer pins a version
- **WHEN** a request uses `model=glm-5.3-flash`
- **THEN** it selects that version's exact ID regardless of the family's `latest` setting

#### Scenario: Maintainer uses an existing selector
- **WHEN** a request supplies a registered exact ID or a legacy selector that uniquely resolves to a registered ID
- **THEN** the review uses that registered ID

#### Scenario: Registry contains an invalid mapping
- **WHEN** a family has a missing or unlisted `latest` ID, or multiple keys resolve to the same selector
- **THEN** ToFaRev rejects the registry before using it for selection or suggestions
