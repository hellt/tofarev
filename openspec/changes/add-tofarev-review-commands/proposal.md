# Proposal

## Why

Containerlab maintainers request ToFaRev reviews through a slash command and read findings in a conversation comment. Pi gives ToFaRev a basis for stronger lifecycle reviews, while bot mentions and inline threads make reviews easier to use.

## What Changes

- Start reviews from `@tofarev-bot review` or `@tofarev review` in a new PR conversation comment. Keep `/tofarev review` available during rollout.
- Use one `models.yaml` with a `latest` model ID and versioned aliases under each family. Use the same mappings for model selection and hints.
- Add live command, argument, and model completion to the Containerlab PR conversation editor through a Chrome extension.
- **BREAKING** Replace the App publishing identity with the dedicated `tofarev-bot` GitHub account. Callers configure its credentials and numeric user ID when they upgrade the Bot workflow pin.
- Publish an advisory GitHub review with inline comments at verified diff locations. Keep the conversation report and commit links available for every validated finding.
- Improve Pi's review instructions for upgrades, shared resources, and state that spans lifecycle commands. Render reader-facing reports from Pi's validated structured findings.

## Capabilities

### New Capabilities

- `review-command-completion` provides live command and model suggestions in the GitHub PR conversation editor.

### Modified Capabilities

- `review-requests` accepts mention commands and recovers status comments and inline reviews by request identity.
- `code-review` defines the grouped model mappings, lifecycle review policy, and structured result per diff range.
- `review-reports` defines machine-account authorship, advisory inline reviews, and summary fallback.

## Impact

- ToFaRev changes its CLI, Bot workflow, caller generators, review policy, report publisher, and installation documentation.
- Containerlab updates the Caller workflow on its default branch after sandbox verification. GitHub-hosted Actions runs the review container and Token Factory serves model inference.
- Maintainers install the Chrome extension to get live hints. GitHub delivers each submitted command through `issue_comment`.
