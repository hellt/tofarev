# Proposal

## Why

ToFaRev uses OpenCode for both PR reviews and conference digests. Pi lets ToFaRev use `mosquito/tokenfactory-pi` and continue large reviews through repeated compaction.

## What Changes

- Run PR reviews and conference digest writing with the Pi SDK in the review container.
- Pin `tokenfactory-pi` and load it explicitly. Route Token Factory requests through ToFaRev's inference proxy.
- Give Pi snapshot-scoped review tools and a separate digest tool for fetching eligible program pages.
- Review every reviewable changed range at the recorded revisions. Replace file, snapshot, and diff truncation with incremental reads.
- Use the model's native context window and compact as often as needed. Remove job-wide token and model-call quotas for PR review.
- Capture Pi sessions for live and final GitHub Pages transcripts. Publish findings through the existing GitHub report workflow.
- Replace the OpenCode runtime dependency and integration test command with their Pi equivalents.

## Capabilities

### New Capabilities

- `conference-digests` covers the digest writer's page retrieval, retry, and artifact output.

### Modified Capabilities

- `code-review` requires full coverage of reviewable changes and continuation across model context windows.
- `review-reports` captures Pi session activity for live and final reports.
- `review-requests` records the optional `model=` selector that the command parser already accepts.

## Impact

- Runtime entry points include `review`, `digest`, `probe`, and `evaluate`.
- The review container installs the pinned Pi SDK and `tokenfactory-pi` from the npm lockfile.
- The bot workflow and digest workflow use the same Pi-based image in one cutover.
- Source preparation and review verification cover diffs that exceed a single model context window.
- The runtime tests cover Token Factory requests, tool restrictions, review transcripts, and digest artifacts.
