# Tasks

## 1. Pi worker and Token Factory provider

- [x] 1.1 Add the two pinned runtime packages to `package.json` and `package-lock.json`. Verify both imports inside the review image built with `npm ci --ignore-scripts`.
- [x] 1.2 Extract the inference proxy and review policy from the OpenCode launcher. Verify the existing proxy tests and the policy hash used by the Prepare job.
- [x] 1.3 Add the shared Pi worker with an isolated working directory, bounded process messages, and an allowlisted environment. Test cancellation, cleanup, and absence of real credentials from worker output.
- [x] 1.4 Load `tokenfactory-pi` through its factory and bind its provider to the loopback proxy. Test selector resolution, exact-ID selection, and registration with the selected model's verified native capacities.
- [x] 1.5 Enable repeated Pi compaction and recovery from oversized requests on the PR review path. Test streamed tool calls and transient retries. Verify review continues with legacy low token or turn settings and digest calls honor their configured budgets.
- [x] 1.6 Update `docs/models.md` and the runtime configuration guide with model capacity lookup and the review and digest controls. Verify the code links and selector examples with `test/docs.test.ts`.

## 2. Full PR source coverage

- [x] 2.1 Stream the recorded diff, change inventory, and reviewable blobs into the source snapshot. Test a file, snapshot, and diff beyond the former byte cutoffs and verify the publisher can validate their locations.
- [x] 2.2 Give the worker snapshot-scoped read, grep, and file matching tools with continuation offsets. Verify it reads through a long changed line, rejects out-of-snapshot paths, and ignores PR-supplied Pi resources.
- [x] 2.3 Connect `review` to the worker with the versioned system policy and separate source input. Test a PR that spans multiple compactions. Verify the reviewer continues after a premature final response and reaches the last changed range.
- [x] 2.4 Persist completed ranges and validated findings outside Pi's compacted context. Test that early findings survive repeated compaction and that strict parsing, location validation, and same-session repair still work.
- [x] 2.5 Retire the PR review's forced early finalization and align preparation and review with the runner's execution window. Test that interruption publishes validated findings and unfinished scope, or fails when no usable result exists.
- [x] 2.6 Move `probe` and `evaluate` through the Pi review path. Verify the opt-in guard and tool evidence check. Update the review, source context, smoke test, and evaluation guides with the exercised commands.

## 3. Review session sharing

- [x] 3.1 Convert Pi session activity to the ToFaRev snapshot format. Test tool call and result pairing, available reasoning, validated findings, and acceptance of historical snapshot IDs.
- [x] 3.2 Write initial, periodic, and final snapshots atomically. Verify an oversized transcript or publisher error allows review to continue. Test failed reviews and the shared URL for running and final comments.
- [x] 3.3 Update the session sections of the report and configuration guides. Verify the documented snapshot and download filenames against the Pages publisher test.

## 4. Conference digest writing

- [x] 4.1 Connect the digest writer to the shared Pi worker and use the selected model for the entire run. Verify stage calls, supplied PDF or slides text, and model metadata in the output fixture.
- [x] 4.2 Implement `webfetch` with the selected-program allowlist and bounded public page retrieval. Test eligible pages, other links, and disallowed redirect targets with an injected fetch service.
- [x] 4.3 Route unfinished writing through the tool-free retry when budget remains. Test usable output, failed output, and the `digest.md` and `result.json` workflow contract. Update `docs/digest.md`.

## 5. Runtime cutover

- [x] 5.1 Remove the OpenCode runtime package, CLI launcher, and local session server. Verify both container entry points work with the resulting lockfile and image.
- [x] 5.2 Replace `test:opencode` with `test:pi` and update `scripts/test-container.sh`. Verify both commands run the migrated integration suites.
- [x] 5.3 Update the README and remaining current runtime documentation. Check that the guides name the installed runtime, the configured extension, and the test commands in `package.json`.

## 6. End-to-end verification

- [x] 6.1 Run `npm run check`, `npm run test:pi`, `npm run test:e2e`, and `npm run test:container`. Confirm admission, full review of a large diff across repeated compaction, publication, digest output, and credential isolation through the normal entry points.
- [x] 6.2 Run the opt-in Token Factory probe when test credentials and model access are available. Report whether streamed tools and a validated review succeeded, or record the unavailable prerequisite.

The live probe was unavailable because this environment lacked `TOFAREV_API_KEY` and `TOFAREV_LIVE=1`. The container probe passed with a fake streaming provider and required both a completed source tool call and a validated review.
