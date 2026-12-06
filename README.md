# ToFaRev

On-demand PR reviews using Pi and Nebius Token Factory in GitHub Actions.

An allowed maintainer posts `@tofarev review` in a PR conversation. Reviews default to the `glm` family in `models.yaml`. Add `model=<selector>` to choose a different model. The bot reports P0–P4 findings in one status comment and posts verified inline findings under **Files changed**. [Model selection](docs/models.md)

The canonical [review policy](prompts/containerlab-review.md) checks correctness, clarity, performance, repository Karpathy/Ponytail rules, documentation and topology/schema consistency. Source is treated as data; PR code is never executed.

```sh
npm ci --ignore-scripts
npm run check
npm run test:pi
npm run test:e2e
npm run test:container
npm run preview
```

Requires Node.js 24.20.0. The Docker image pins Pi to `@earendil-works/pi-coding-agent@1.8.0` and the Token Factory extension to `tokenfactory-pi@0.3.0`. [Version pins](package.json#L27-L34)

Review processes every changed text range, compacting context as needed. Set `shareSessions: true` to publish session transcripts during and after a review. See the [session configuration](docs/configuration.md).

- [Installation and rollback](docs/install.md)
- [Interactive operation guide](docs/how-it-works.html)
- [Sandbox smoke test](docs/smoke-test.md)
- [Settings and secrets](docs/configuration.md)
- [Request lifecycle](docs/requests.md)
- [Source snapshots and review coverage](docs/source-context.md)
- [Runtime isolation and compatibility](docs/runtime.md)
- [Reports and previews](docs/reports.md)
- [Live model probe and prompt evaluation](docs/evaluation.md)
- [Model selection](docs/models.md)
- [Live comment completion in Chrome](docs/completion.md)
- [Conference digests](docs/digest.md)

The Caller workflow uses `TOFAREV_API_KEY` for inference and `TOFAREV_BOT_TOKEN` for GitHub publication. [Installation](docs/install.md)
