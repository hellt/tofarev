# Configuration

The CLI reads `TOFAREV_CONFIG` only when explicitly set to a trusted JSON file. Production defaults are `srl-labs/containerlab` (repository ID `290960521`), commenters `hellt`, `flosch62`, `kaelemc`, and App slug `tofarev`. Never load this file from a PR. A sandbox installation must supply its own repository name and numeric ID; keep the same three-user allowlist unless deliberately testing another trusted configuration.

All settings are validated; unknown keys are errors. The endpoint is fixed to `https://api.tokenfactory.nebius.com/v1`. The `model` setting selects the default model; see [model selection](models.md).

| Setting | Default / maximum |
| --- | --- |
| `model` | `zai-org/GLM-5.3-Flash`; an exact ID, or a Kimi, GLM or DeepSeek selector such as `glm 5.3` |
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

The publisher receives a short-lived `TOFAREV_GITHUB_TOKEN` created from the separately configured GitHub App credentials. `TOFAREV_APP_CLIENT_ID` is a repository variable and `TOFAREV_APP_PRIVATE_KEY` is a repository secret. The inference container receives neither. GitHub event and run metadata come from the standard `GITHUB_EVENT_PATH`, `GITHUB_EVENT_NAME`, `GITHUB_REPOSITORY`, `GITHUB_RUN_ID`, and `GITHUB_RUN_ATTEMPT` variables.

`shareSessions: true` publishes Pi session exports to GitHub Pages. Configure `TOFAREV_PAGES_DEPLOY_KEY` as an Actions secret in the caller repository, and forward it explicitly. The SSH deploy key needs write access to the Pages repository. The runner host holds the key. Use the custom Pages workflow on `gh-pages`. [Pages workflow](../.github/workflows/pages.yml)

For local capture, set `TOFAREV_SESSION_DIR` to a writable directory and run `review` with `shareSessions: true`. Capture writes `snapshot.json` initially, every 15 seconds, and at completion. The final snapshot can record a failed review. Pages serves `index.html` and the downloadable `session.json`.

To publish an export, run `node dist/src/cli.js publish-session /path/to/snapshot.json`. Supply the Pages key, trusted configuration, `GITHUB_RUN_ID`, and `GITHUB_RUN_ATTEMPT` in the environment. The command emits `{"url":"..."}` after the branch push succeeds. Pages deployment completes asynchronously.
