# Spec Delta

## MODIFIED Requirements

### Requirement: Shared review session and collapsed details
When trusted configuration enables session sharing, the runner SHALL capture local review session activity. It SHALL publish prompts, assistant messages, available reasoning, tool inputs and outputs, and any validated final review. The runner SHALL export self-contained HTML and downloadable JSON to a dedicated GitHub Pages branch. The publisher SHALL derive the session link from trusted workflow and Pages metadata. Running and final comments SHALL place that link immediately before the workflow run link. Public transcripts SHALL exclude publisher and inference credentials.

#### Scenario: Review is still running
- **WHEN** session exports are enabled and publication is available
- **THEN** the runner publishes an initial snapshot and updates the same run-specific URL at the configured interval
- **AND** a separate status publisher adds the trusted URL to the running comment

#### Scenario: Review finishes or fails
- **WHEN** reviewer execution ends
- **THEN** the runner captures a final snapshot of the available session before cleanup
- **AND** it attempts publication for both successful and failed reviews

#### Scenario: Simultaneous reviews publish
- **WHEN** multiple reviews push exports to the Pages branch
- **THEN** each review uses a separate run-specific path and push retries preserve other sessions without force-pushing

Each summary row SHALL have a corresponding default-collapsed HTML `details` block below the table. Its `summary` SHALL repeat the finding's priority and title. The block SHALL include source links, problem, triggering conditions, impact, and suggested correction from the validated review result. These blocks SHALL appear whenever findings exist. Valid findings and their coverage status SHALL survive a sharing failure.

The report SHALL place an H2 heading `Detailed findings:` between the summary table and individual finding blocks. The report SHALL put scope and coverage notes in a default-collapsed `review conditions` block after the findings. Failed, partial, and stale notices SHALL remain visible above the table.

#### Scenario: Session export succeeds
- **WHEN** the runner publishes the captured session snapshot to the Pages branch
- **THEN** the report includes its summary table, matching collapsed detail blocks, clickable source references, session link, and branded footer

#### Scenario: Sharing service fails
- **WHEN** a valid review cannot publish its final session export
- **THEN** the report includes its findings and collapsed details, any known session link, and an upload status notice

#### Scenario: Reader expands a finding
- **WHEN** a reader opens a finding's collapsed block
- **THEN** the block shows the supporting detail for that summary row, with code snippets or diagrams when useful
