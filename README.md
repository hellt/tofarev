# ToFaRev

On-demand PR reviews using Pi and Nebius Token Factory in GitHub Actions.

`hellt`, `flosch62` or `kaelemc` posts `/tofarev review` in a PR conversation, optionally with a model: `/tofarev review model=glm 5.3`. ToFaRev reviews that recorded revision and updates one bot-owned comment with P0–P4 findings, a summary table, expandable details, immutable source links. Optional diagrams use GitHub Mermaid syntax.

The canonical [review policy](prompts/containerlab-review.md) checks correctness, clarity, performance, repository Karpathy/Ponytail rules, documentation and topology/schema consistency. Source is treated as data; PR code is never executed.

```sh
npm ci --ignore-scripts
npm run check
npm run test:pi
npm run test:e2e
npm run test:container
npm run preview
```

Requires Node.js 24.20.0. The Docker image pins Pi to `@earendil-works/pi-coding-agent@1.8.0` and the Token Factory extension to `tokenfactory-pi@0.3.0`. [Version pins](package.json#L27-L29)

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
- [Conference digests](docs/digest.md)

Local implementation does not install a GitHub App or activate reviews in Containerlab. The existing `TOFAREV_API_KEY` repository secret is the inference secret used by the consumer workflow.
