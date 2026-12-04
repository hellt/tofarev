# Report previews

The shared preview shows the summary table, collapsed details, session link, and inline review link. Run `npm run preview -- shared` to reproduce it. [Shared preview](examples/shared.md)

## Inline findings

ToFaRev can submit one advisory GitHub `COMMENT` review for the recorded head. Verified additions and deletions get inline comments under **Files changed**. Each comment gives the severity, problem, trigger, impact, and correction. The status comment links to the inline review.

When a finding lacks a valid diff anchor, its full details stay in the status comment. This also covers a changed PR comparison or a GitHub inline publication failure. Those findings keep their original commit links. Reruns recover an existing inline review by its request marker and verified author. [GitHub reviews](https://docs.github.com/en/rest/pulls/reviews#create-a-review-for-a-pull-request)

Run `npm run preview` or `npm run preview -- partial`. To save clean Markdown without npm's log preamble:

```sh
npm run build
node dist/src/cli.js preview findings > /tmp/tofarev-preview.md
```

Supported examples: [findings](examples/findings.md), [empty](examples/empty.md), [partial](examples/partial.md), [stale](examples/stale.md), [failed](examples/failed.md). They deliberately use illustrative file names and SHAs, so their links demonstrate syntax rather than real revisions. Production links use recorded commits and validated file/line ranges.

Each finding has a `PX - Summary` row with an immutable source link and a matching collapsed details block. Expanding it shows the problem, trigger, impact, and suggested correction. The report orders findings from P0 through P4. Coverage notes identify any unreadable or unfinished scope. The session viewer shows the final validated review, tool inputs and outputs, available reasoning, and message metadata.

The summary table is followed by `## Detailed findings:` and the individual collapsed findings. Review scope and coverage bullets appear in a final collapsed block titled `review conditions`, after all findings. Failed, partial, and stale status notices remain visible above the table.

The footer displays `Powered by` and the official Nebius Token Factory logo, linked to the service. The logo uses light and dark variants at 22 pixels high. See [asset provenance](../assets/README.md).

The final report footer also names the model that ran. A middle dot follows the Token Factory logo, then the vendor mark at 20 pixels high, then the model name in grey: for example `· [Z.ai mark] GLM-5.3`. GitHub Markdown has no colour syntax, so the name is written as GitHub math, ``$`\color{gray}\textsf{GLM-5.3}`$``, which GitHub renders as grey text. Chrome shows it in the math font, which is a serif. Email notifications do not render math and show the TeX source instead. The marks come from the Token Factory model catalog; see [vendor mark provenance](../assets/models/README.md). A model from another vendor shows its name without a mark. Status comments keep the plain footer, because the model is resolved only when the review runs.

The generated Caller workflow sets `shareSessions` to `true`. GitHub Pages hosts the exported conversation and source excerpts. The inference proxy holds its own key. GitHub publishing and Pages credentials stay outside the review container. [Default session index](https://hellt.github.io/tofarev/)

The runner captures Pi activity in `snapshot.json` and publishes it at the same URL during and after review. The default publication interval is two minutes. The status publisher adds the session link before `Workflow run`. Running pages refresh every minute and show the latest snapshot time. The viewer renders messages and tool output as text and offers a `session.json` download. The final comment includes validated findings even when an export fails.

Model text is escaped as literal text, including HTML, Markdown fences, table pipes, mentions and arbitrary links. Model text cannot supply publishing metadata or a URL. Optional diagrams pass a restricted versioned grammar: plain flowchart nodes/edges or sequence participants/messages; no HTML, links, directives or styling. Invalid diagrams are omitted. GitHub supports [Mermaid fences](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams) and [details sections](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/organizing-information-with-collapsed-sections). Final rendering still needs a live sandbox check.

The default comment budget is 60,000 UTF-8 bytes. Truncation removes whole lowest-priority findings, including their matching table rows/details, reports the omitted count and preserves closing markup and the footer. A report with omitted findings is partial.

For large reviews, the result artifact can include `session/findings.jsonl` with all validated findings. The summary presents up to 100 and reports the total when more were retained.
