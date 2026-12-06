# PR review

ToFaRev reviews recorded changes and the surrounding repository code. For state or ownership changes, Pi traces relevant paths across Containerlab's lifecycle commands. It checks upgrades, retries, and shared resources. The policy also checks documentation, topology schema, and unnecessary complexity.

The system policy comes from `prompts/containerlab-review.md`. The request marker records the SHA-256 hash of the policy and result contract. Pi receives both as system instructions and the diff as separate input. ToFaRev reads the repository review standards from the recorded target-base commit. [Source context](source-context.md)

Pi returns one structured result per diff range, including a short prose summary of the changes reviewed so far. Findings use the original file, revision, and line range. The reviewer validates each result and offers bounded repairs with validation feedback when needed. It keeps the PR summary, findings, and completed ranges outside Pi's compaction summaries. The renderer uses them for GitHub and the session export.

Review uses the model's native context window and repeats compaction as needed. The runner continues to the end of the recorded diff when Pi returns an early response. If interrupted after a usable result, the report includes available findings and describes unfinished scope. The publisher owns comment formatting, GitHub metadata, and source links. [Runtime](runtime.md) · [Report previews](reports.md)

Run `npm run test:pi` to exercise the pinned runtime and streamed tool calls with a fake provider. Run `npm run test:container` to verify the container boundary. [Live model evaluation](evaluation.md)
