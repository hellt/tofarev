# Runtime

Both workflows build the same review image with Node.js 24.20.0 and `npm ci --ignore-scripts`. The Dockerfile pins the Node image by digest and installs Debian ripgrep 13.0.0-4+b2. [Dockerfile](../Dockerfile) · [npm lockfile](../package-lock.json)

- Pi SDK `@earendil-works/pi-coding-agent@1.8.0`. [Version pin](../package.json#L27) · [Upstream SDK documentation](https://github.com/earendil-works/pi/blob/v1.8.0/packages/coding-agent/docs/sdk.md)
- Token Factory extension `tokenfactory-pi@0.3.0`. [Version pin](../package.json#L29) · [Upstream extension](https://github.com/mosquito/tokenfactory-pi)

The parent starts Pi in a temporary directory with an allowlisted environment and in-memory settings. It loads the Token Factory extension through its exported factory and disables automatic resource discovery. The extension registers the selected model for the loopback inference proxy with a placeholder credential. The proxy uses `TOFAREV_API_KEY`, enforces the model ID, and forwards `/chat/completions` to Token Factory. It applies the configured reasoning effort and retries transient failures up to three times. Logs include counts, request sizes, and timings.

## PR review

The review worker can read, search, and match files within the read-only snapshot. Path checks use the resolved snapshot path. The image runs as a non-root user with a read-only root filesystem. The container lacks the Docker socket and GitHub or Pages credentials. Tool permissions control agent actions. The parent uses container networking to call Token Factory.

Pi compacts against the selected model's native context window. ToFaRev feeds successive diff ranges and subdivides ranges when the provider rejects their size. Each accepted result updates the findings and coverage kept outside Pi's context. Legacy review token, turn, request-byte, and duration settings do not govern PR review. The Prepare and Review jobs use the GitHub-hosted runner window. Review reserves two minutes to upload its artifacts.

An interruption publishes validated findings and identifies unfinished scope. A run without usable analysis publishes a failure. The publisher builds the GitHub comment from trusted metadata and checks source locations against prepared line counts. [Source context](source-context.md) · [Review reports](reports.md)

## Conference digests

The writer uses the same Pi worker and one selected model across staging, writing, and retry. The writer tool fetches eligible public program pages. Digest budgets still govern request size, output, context, turns, and duration. [Digest workflow](digest.md) · [Configuration](configuration.md)

## Session exports

With `shareSessions: true`, ToFaRev captures Pi messages, tool activity, available reasoning, and the final validated review. It writes `snapshot.json` atomically at start, every 15 seconds, and at completion. The export can record a failed review. Transcript size and publication errors leave review progress and findings available independently.

The host publishes the first export, then updates it every `sessionPages.intervalSeconds` (120 seconds by default) and at completion. Pages serves HTML and downloadable `session.json` at the same run URL. The running page refreshes every minute. The host holds `TOFAREV_PAGES_DEPLOY_KEY` and writes to the configured `gh-pages` branch. Run and attempt IDs distinguish concurrent runs and reruns. GitHub retains the transcript artifact for seven days. [Session configuration](configuration.md)

## Verification

```sh
npm run check
npm run test:pi
npm run test:e2e
npm run test:container
```

The Pi suite runs the pinned SDK against a fake streaming provider. It checks permitted tools, repeated compaction, repair, session capture, and digest writing. The end-to-end suite covers recorded Git revisions through comment publication. The container suite exercises the same runtime under production filesystem and process restrictions. [Live model evaluation](evaluation.md)
