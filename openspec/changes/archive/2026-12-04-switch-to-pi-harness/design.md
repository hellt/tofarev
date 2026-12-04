# Design

## Context

`src/opencode.ts` owns both OpenCode integration and the inference proxy. `src/digest.ts` uses the proxy for staging and calls OpenCode for the final writing step. `src/sharing.ts` reads sessions from a temporary OpenCode server. The Publish job and the Pages publisher consume ToFaRev artifacts. See [the proposal](proposal.md) for the change scope.

The current selector accepts a trusted exact model ID without a catalog call. It resolves free-text selectors using Token Factory's catalog. `src/source.ts` can omit changed content at the configured file, snapshot, or diff byte limits. The review launcher can also finalize analysis early at the configured call allowance or deadline.

## Goals / Non-Goals

### Goals

- Use one Pi worker entry point for review and digest writing.
- Keep authentication and enforcement in the parent inference proxy.
- Complete PR review across as many model context windows as the changed source requires.
- Deliver review and digest output through the current workflow artifacts and terminal statuses.

### Non-Goals

The existing caller workflows own trigger and input handling. The Prepare job owns admission and source preparation. The Publish job owns GitHub comments and their metadata. The host Pages publisher owns transcript publication.

## Decisions

### Run the Pi SDK as a child process

Start a worker with `process.execPath` from the trusted review image. Give it a temporary working directory, in-memory Pi settings, and a minimal environment. Use bounded messages across the process boundary for input, session activity, and results. The parent owns cancellation and holds the real inference key. The SDK gives ToFaRev direct control of provider registration, tools, and session events. [Pi SDK](https://github.com/earendil-works/pi/blob/v1.8.0/packages/coding-agent/docs/sdk.md)

### Load the Token Factory provider explicitly

Pin `@earendil-works/pi-coding-agent@1.8.0` and `tokenfactory-pi@0.3.0` in the npm lockfile. Install the packages with the review image's `npm ci --ignore-scripts`. Load the extension's exported factory explicitly. Disable automatic discovery of project and user resources, including instructions, extensions, and saved overrides.

Resolve the exact model ID in the parent with ToFaRev's existing selector. For a trusted exact ID, use that ID directly and look up its capacity when needed. For PR reviews, use verified Token Factory context and output limits for the selected model. Supply the selected catalog entry to the extension through `fetchImpl`. Apply the verified capacities at registration so extension defaults cannot lower them. Use provider-documented capacities if the catalog omits a field. [Token Factory model catalog](https://nebius.com/token-factory/models)

Wrap the extension's provider registration. Bind the selected `nebius` model to the loopback proxy URL and give it a placeholder key. Require the exact model and proxy URL before sending any prompt. The extension's default setup targets Token Factory directly for catalog and inference requests. The factory's custom catalog fetch and Pi's explicit registration let ToFaRev route both paths with the published package. [Extension factory](https://github.com/mosquito/tokenfactory-pi/blob/7836c7742d53d318aa0239bceca2bf650c05e50f/index.ts#L282) · [Provider registration](https://github.com/mosquito/tokenfactory-pi/blob/7836c7742d53d318aa0239bceca2bf650c05e50f/index.ts#L198)

### Prepare and inspect the complete diff

Stream Git's changed-path records, diff, and text blobs into the read-only source snapshot at the recorded revisions. Replace the file, snapshot, and diff byte cutoffs with paged access. Index changed ranges and line counts on disk. Keep the workflow handoff small and provide the Publish job with line counts it can check independently.

Give Pi successive changed ranges with access to surrounding files. When a single line exceeds a tool response, page it by offset and preserve its original line number. Keep completed ranges and validated findings in a record outside the model context. Advance a range after the worker returns a usable analysis for it. If Pi answers early, continue from the remaining ranges. Assemble the review from validated results and derive source coverage from the completed ranges. Apply GitHub comment size limits during rendering.

### Continue reviews through compaction

Use the model's native context window with enough room for generation and compaction. When the next request approaches that window, compact earlier messages and continue with the pending range. If a request exceeds a provider context or transport limit, compact or send a smaller range and retry. Repeat as needed. Persist coverage and findings incrementally so Pi's lossy summaries cannot discard them. [Pi compaction](https://github.com/earendil-works/pi/blob/v1.8.0/packages/coding-agent/docs/compaction.md)

The inference proxy enforces the exact model and reasoning effort and owns transient provider retries. Count usage for observability. Remove PR review finalization driven by aggregate token use, call counts, or the OpenCode-era deadline. Let the Prepare and Review jobs use the runner's execution window. If an actual interruption stops progress, publish available validated findings with the outstanding scope. Report failure if no usable result exists. [GitHub Actions limits](https://docs.github.com/en/actions/reference/limits)

Apply the digest workflow's configured request, output, turn, and deadline controls across staging, writing, compaction, and retry. Keep accepting existing `limits` configuration keys during the cutover. Document the controls that apply to each workflow.

### Give each workload its own tools

For PR review, pass the canonical policy as system instructions and the PR context as separate input. Register read, grep, and file matching with path checks at the source snapshot boundary. Use resolved paths for containment and make larger tool results pageable. Pass only validated findings to the renderer. When a result is invalid, ask once for its repair in the same Pi session.

For digest writing, derive the `webfetch` allowlist from selected `page:` links for items with no usable extracted text. Enforce it in the tool. Bound fetch time, response bytes, and redirects. Validate redirect destinations and restrict fetching to public HTTP(S) pages. Staging and PDF or slides extraction run in the existing application code. If writing fails with budget available, use the existing tool-free retry and Markdown checks.

### Export review sessions through the current publisher

Map Pi messages and events to the ToFaRev `snapshot.json` envelope. Match tool calls to results by call ID. Include available reasoning and the validated review. Write an initial snapshot and bounded periodic updates atomically. Capture the final available transcript before cleanup, including on failure. Use the existing run identity for Pages URLs and the existing viewer for HTML and downloadable JSON. Accept historical snapshot IDs and the IDs used by the Pi adapter.

## Risks / Trade-offs

- Provider stream differences → Test streamed tool calls, usage, and structured output with the pinned packages. Use the opt-in Token Factory probe for live compatibility.
- Compaction summarizes earlier context → Test multiple compactions with a finding before the first and changed ranges after the last.
- Provider catalog metadata can differ from Pi's needs → Verify model capacity and context overflow recovery in the fake provider suite.
- Session history grows across compactions → Keep review progress on disk. If history must be moved out of memory, resume Pi from the compacted context and review record.
- Transcript publication can lag or fail → Keep the latest valid snapshot available and publish valid findings independently of session export.

## Migration Plan

1. Verify the pinned Pi packages in the review image with the fake provider.
2. Verify a PR review that exceeds one context window, live and final sessions, and digest artifacts through their existing entry points.
3. Use the opt-in Token Factory probe in an environment with model access before repinning caller workflows.
4. Cut over both workflows at one bot commit. For rollback, restore the previous workflow SHA and matching `bot_ref`.
