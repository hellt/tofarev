# Requests and recovery

Post `@tofarev review` in a new conversation comment on an open PR. Add `model=glm` on the same line to select the configured latest GLM release. Use `@tofarev help` to list the supported commands and model aliases. The review command also accepts the existing `@tofarev-bot` and `/tofarev` prefixes. [Model selection](models.md)

The Caller workflow listens for `issue_comment` events with the `created` action. It checks the PR, author, and command prefix. The Prepare job verifies the exact command and fetches the comment again. It accepts allowlisted human authors in the configured repository. Edited comments, quotes, issue comments, and diff-line comments do not start a review.

An accepted review has one status comment from `tofarev`. The hidden request marker records the repository, trigger comment, reviewed commits, selected model ID, policy hash, state, and workflow run. The report transitions from `running` to `completed`, `partial`, or `failed`. If GitHub accepts inline findings, the status comment links to the advisory review.

Reruns serialize by repository ID and trigger comment ID. Completed and partial requests retain their report and skip inference. An interrupted or failed request keeps its recorded source and model when available. A new command comment starts a new review. When the PR moves, the status comment labels the older comparison and preserves the original links.

The bot checks the numeric account ID before writing. It recognizes legacy markers from the configured App to avoid duplicating a report. Recover an incomplete App-owned request from its original workflow run. Keep its publishing credentials available while that workflow is in use.

If a comment or review write may have succeeded, ToFaRev looks up its marker. It retains findings in the status comment if inline publication fails. When GitHub rejects the status update, the workflow reports the failure without revealing credentials.

Deleting the status comment removes the stored request state. A canceled runner can leave a running comment. Use the original workflow run to recover it.

New issue comments can leave skipped entries in Actions. The Caller workflow filters unrelated comments before starting jobs.
