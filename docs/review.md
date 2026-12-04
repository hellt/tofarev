# PR review

ToFaRev reviews recorded changes and the surrounding repository code. The policy covers regressions, missing documentation and schema updates, and unnecessary complexity. For a missing counterpart, the finding points to the introducing code and names the missing update.

The system policy comes from `prompts/containerlab-review.md`. The request marker records its SHA-256 hash. Pi receives the policy and result contract as system instructions and the diff as separate input. Repository review rules are read from the recorded target-base commit. [Source context](source-context.md)

ToFaRev passes every reviewable changed range to Pi, which can read or search related source. Findings use the original file, revision, and line range. The parent validates each result and offers one same-session repair when needed. It retains findings and completed ranges independently of Pi's compaction summaries.

Review uses the model's native context window and repeats compaction as needed. The runner continues to the end of the recorded diff when Pi returns an early response. If interrupted after a usable result, the report includes available findings and describes unfinished scope. The publisher owns comment formatting, GitHub metadata, and source links. [Runtime](runtime.md) · [Report previews](reports.md)

Run `npm run test:pi` to exercise the pinned runtime and streamed tool calls with a fake provider. Run `npm run test:container` to verify the container boundary. [Live model evaluation](evaluation.md)
