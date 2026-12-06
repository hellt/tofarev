# Configuration

The CLI reads `TOFAREV_CONFIG` only when it points to a trusted JSON file. Default repository settings use `srl-labs/containerlab` (ID `290960521`) and the `hellt`, `flosch62`, and `kaelemc` allowlist. For a sandbox, use the test repository name, numeric ID, and allowlist.

All settings are validated; unknown keys are errors. The endpoint is fixed to `https://api.tokenfactory.nebius.com/v1`. The `model` setting selects the default model; see [model selection](models.md).

| Setting | Default / maximum |
| --- | --- |
| `botUserId` | Numeric ID of `tofarev`. Required for GitHub publication. |
| `appSlug` | `tofarev`. Used to identify legacy App status comments during migration. |
| `model` | PR reviews default to `glm` from `models.yaml`. Digests default to `zai-org/GLM-5.3-Flash`. Accepts an exact ID or a model selector. |
| `limits.durationMs` | Digest only. 1800000 (30 minutes). |
| `shareSessions` | false in the CLI; true in the generated public-repository caller |
| `sessionPages.repository` | `hellt/tofarev`; publishes to its `gh-pages` branch |
| `sessionPages.intervalSeconds` | 120; accepts 60–900 seconds |
| `reasoningEffort` | `high`; accepts `low`, `high`, or `max` |
| `limits.turns` | Digest only. Unset by default or 1–1000 calls. |
| `limits.contextTokens` | Digest only. 100000 tokens, maximum 1000000. |
| `limits.requestBytes` | Digest only. 2097152 HTTP request bytes, maximum 16777216. |
| `limits.outputTokens` | Digest only. 16384 tokens per response, maximum 131072. Includes reasoning tokens. |
| `limits.blobBytes`, `limits.snapshotBytes`, `limits.diffBytes` | Legacy settings accepted for existing callers. Preparation streams the full reviewable source. |
| `limits.reportBytes` | 60000 bytes for the GitHub comment. |

PR review uses the selected model's native context window and continues across compactions and range results. Prepare and Review use the GitHub-hosted runner window. Review reserves the last two minutes to upload its artifacts.

`TOFAREV_API_KEY` is the existing Containerlab Actions secret for Token Factory. Forward it explicitly to the reusable workflow. The reviewer is the only job receiving it. Local live probes read the same environment variable. Never put credentials in JSON settings, prompts, source artifacts, or CLI arguments.

The Bot workflow reads `TOFAREV_BOT_TOKEN` from the Caller workflow and supplies it to GitHub write steps as `TOFAREV_GITHUB_TOKEN`. The Review job keeps that credential outside the review container. GitHub supplies the event and run metadata through its standard `GITHUB_*` variables.

`shareSessions: true` publishes Pi session exports to GitHub Pages. Configure `TOFAREV_PAGES_DEPLOY_KEY` as an Actions secret in the caller repository, and forward it explicitly. The SSH deploy key needs write access to the Pages repository. The runner host holds the key. Use the custom Pages workflow on `gh-pages`. [Pages workflow](../.github/workflows/pages.yml)

For local capture, set `TOFAREV_SESSION_DIR` to a writable directory and run `review` with `shareSessions: true`. Capture writes `snapshot.json` initially, every 15 seconds, and at completion. The final snapshot can record a failed review. Pages serves `index.html` and the downloadable `session.json`.

To publish an export, run `node dist/src/cli.js publish-session /path/to/snapshot.json`. Supply the Pages key, trusted configuration, `GITHUB_RUN_ID`, and `GITHUB_RUN_ATTEMPT` in the environment. The command emits `{"url":"..."}` after the branch push succeeds. Pages deployment completes asynchronously.
