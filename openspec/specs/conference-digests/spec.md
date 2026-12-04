# conference-digests Specification

## Purpose

Produce checked conference digests from caller-supplied program prompts. The digest workflow returns artifacts for the caller to publish.

## Requirements

### Requirement: Digest inference budget
The digest workflow SHALL read the caller prompt at the requested commit. The stages and writer SHALL use the same Token Factory model selected from trusted configuration. The inference proxy SHALL enforce one set of configured budgets across stage calls, writing, compaction, and retry.

#### Scenario: Large program reaches the writer
- **WHEN** a program exceeds the single-pass threshold
- **THEN** the digest workflow shortlists program items and supplies the selected items to the writer
- **AND** staging and writing calls use the same model and run budget

### Requirement: Bounded page enrichment
The digest writer SHALL expose only a page-fetch tool for eligible program items. It SHALL fetch at most one `page:` link per selected item without extracted source text. The tool SHALL validate the initial URL against the selected items and check redirect destinations. Fetch time and response size SHALL be bounded. Fetched content SHALL enter the prompt as source data.

#### Scenario: Selected item needs page text
- **WHEN** a selected item has no extracted PDF or slides text and includes an eligible `page:` URL
- **THEN** the writer can request that page and receive bounded source text

#### Scenario: Fetch falls outside the program scope
- **WHEN** the writer requests a URL outside the eligible list or the request redirects to a disallowed destination
- **THEN** the tool rejects the disallowed request without fetching that destination

### Requirement: Validated digest artifacts
ToFaRev SHALL check the writer's Markdown and generate its metadata before publication. A usable digest SHALL produce `digest.md` and `result.json` in `tofarev-digest-<key>`. A failed run SHALL produce a failed `result.json` and a failing workflow status.

#### Scenario: Writer returns usable Markdown
- **WHEN** the writer returns a usable digest
- **THEN** ToFaRev applies the program link and heading checks and records the model ID, notes, and statistics

#### Scenario: Writer returns no usable Markdown
- **WHEN** the writer returns no usable digest and inference budget remains
- **THEN** ToFaRev makes one retry without tools using the supplied program and extracted source text
- **AND** if the retry has no usable digest, ToFaRev reports failure
