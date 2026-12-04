# Live sandbox acceptance

Use a public test repository you control. Configure the `tofarev-bot` account and its scoped sandbox token. Set the trusted repository ID and allowed authors. Supply `TOFAREV_API_KEY` and the Pages deploy key when sharing is enabled. [Setup](install.md)

1. Generate a Caller workflow for the published ToFaRev commit. Put it on the sandbox repository's default branch. Configure its allowlist and numeric repository ID.
2. Open a test PR with an introduced defect on a changed line. Add a deletion and a binary change to check base links and coverage.
3. Post `@tofarev-bot help` as an allowed author. Check that the reply lists family and versioned selectors. The Review job should skip.
4. [Load the Chrome extension for the sandbox](completion.md#use-a-sandbox). Type `@tofarev-bot review model=gl`. Check the family and version choices. Select a model and submit with GitHub's Comment button.
5. Check the status comment and the inline thread under **Files changed**. Both should show `tofarev-bot` as author. Confirm the exact model and reviewed SHA.
6. Rerun the completed request. Check that it keeps the original comment and review and skips inference.
7. Push a commit during a new review. Check for the stale notice, immutable source links, and conversation fallback.
8. Try an unauthorized author, a quoted command, an edited comment, and a diff-line comment. Check that each skips paid inference and publication.
9. When sharing is enabled, check the running session link and final session output. Inspect the collapsed findings and Token Factory attribution.
10. Exercise a sandbox credential failure and then restore the scoped credentials. Check that the workflow reports the failure and recovers without duplicate publication.

| Live check | Status | Evidence |
| --- | --- | --- |
| Machine account, avatar, and scoped GitHub publication | Pending | |
| Mention command, help, and Chrome completion | Pending | |
| Token Factory model access and exact model in the report | Pending | |
| Inline review anchors and status comment link | Pending | |
| Rerun skips inference and duplicate publication | Pending | |
| Stale comparison shows original source links | Pending | |
| Unauthorized and unsupported comments skip admission | Pending | |
| Session links, coverage, details, and branding | Pending | |
| Credential failure and recovery | Pending | |
