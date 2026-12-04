# Design

## Context

See [proposal.md](proposal.md) for the motivation. ToFaRev's Pi migration merged in PR #5. Containerlab's Caller workflow still pins `01aba83`, which predates Pi. [Pi PR](https://github.com/hellt/tofarev/pull/5) · [Caller workflow](https://github.com/srl-labs/containerlab/blob/main/.github/workflows/tofarev.yml)

The Caller workflow receives `issue_comment` events. The Bot workflow checks a second time before it prepares a source snapshot. It currently uses an App installation token to update one status comment. The Prepare job records the comparison commits and exports verified source locations. The Review job returns findings that the Publish job renders.

## Goals / Non-Goals

**Goals**

- Run the full review in the repository's existing Actions workflow.
- Keep the browser's suggestions, request parser, and model resolution aligned with the deployed Bot workflow.
- Publish each finding at a verified diff location or make its evidence available through a commit permalink.
- Make the effect of the revised Pi instructions measurable on the same recorded inputs.

**Non-Goals**

- Webhook hosting and inbox polling.
- Browser store distribution for the first release.
- Automatic promotion from the live Token Factory catalog.
- GitHub apply-patch suggestions or automatic code changes.

## Decisions

### Deliver commands through GitHub Actions

The Caller workflow stays on Containerlab's default branch. It subscribes to `issue_comment` with `types: [created]`. Its coarse gate checks for a PR, a permitted author, and a supported command prefix. Update both caller generators and the checked-in example alongside the Bot workflow. Containerlab supplies its actual allowlist during rollout. [GitHub comment trigger](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#issue_comment)

The Prepare job validates repository and comment identity, author, and the complete command. It fetches the comment again before acting. Accept the two mention spellings and the existing slash form for `review`. Use only the mention spellings for `help`. The parser accepts the existing same-line selector syntax, including optional quotes and spaces around `=`. Help renders usage from the model registry and exits before source preparation.

Containerlab supplies GitHub-hosted runners and explicitly passes the job credentials. The Review job starts Pi in the review container with a read-only source snapshot. The local inference proxy forwards requests for the selected Token Factory model. A new review command uses the recorded PR head, target base, and merge base. [Reusable workflow runners](https://docs.github.com/en/actions/reference/workflows-and-actions/reusing-workflow-configurations#how-reusable-workflows-use-runners)

A webhook receiver could filter comments before dispatching Actions. The existing trigger already delivers the necessary metadata. It can leave skipped entries for unrelated comments.

### Use a dedicated machine account for publication

Publish through the dedicated GitHub user `tofarev-bot`. The user's token gives the status comment and review the same author as the mention. An installation token would attribute them to the App identity. Set the approved Nebius avatar on the account. Configure `botUserId` in trusted configuration after the account exists. Check the authenticated user through `GET /user` before GitHub writes. [GitHub installation authentication](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/authenticating-as-a-github-app-installation)

Use an expiring fine-grained token for the selected repository with Pull requests write access. Store it in the Caller workflow repository as `TOFAREV_BOT_TOKEN`. Pass it to the Prepare, Progress, and Publish jobs only where they call GitHub. Retain the separate Token Factory and Pages credentials. Exclude the bot's numeric ID from admission because GitHub reports machine users as `User`. [Fine-grained token limits](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#fine-grained-personal-access-tokens-limitations) · [GitHub review permission](https://docs.github.com/en/rest/pulls/reviews#create-a-review-for-a-pull-request)

Match new status markers and review markers by numeric author ID and request identity. Recognize matching markers by the configured legacy App for migration lookup. Leave an App-owned request with its original pinned workflow and credentials. Completed requests keep their original report. An incomplete legacy request directs maintainers to the original run for recovery. [Workflow reruns](https://docs.github.com/en/actions/managing-workflow-runs-and-deployments/managing-workflow-runs/re-running-workflows-and-jobs)

### Resolve review models from grouped YAML

Store every supported family and version alias in `models.yaml` in the Bot workflow repository. The public catalog gives the following initial entries for the three supported families. Confirm the deployment key's actual model access in the sandbox. [Token Factory public model data](https://tokenfactory.nebius.com/api/public/models_info)

```yaml
models:
  glm:
    latest: zai-org/GLM-5.4
    glm-5.4: zai-org/GLM-5.4
    glm-5.3: zai-org/GLM-5.3
    glm-5.3-flash: zai-org/GLM-5.3-Flash
    glm-5.2: zai-org/GLM-5.2
  kimi:
    latest: moonshotai/Kimi-K3.1-Pro
    kimi-k3.1-pro: moonshotai/Kimi-K3.1-Pro
    kimi-k3: moonshotai/Kimi-K3
  deepseek:
    latest: deepseek-ai/DeepSeek-V4.1-Flash-1017
    deepseek-v4.1-flash-1017: deepseek-ai/DeepSeek-V4.1-Flash-1017
    deepseek-v4.1-flash-1017-fast: deepseek-ai/DeepSeek-V4.1-Flash-1017-fast
    deepseek-v4-pro-0813: deepseek-ai/DeepSeek-V4-Pro-0813
```

Treat `latest` as the newest supported release listed in the deployed revision. Keep distinct serving variants as explicit aliases. Validate the YAML, unique selectors, canonical provider IDs, and a version entry for each `latest` ID. Package the file with the review container. Reuse the repository's `yaml` parser.

Resolve a family name, versioned alias, or registered exact ID before using legacy matching. Run the existing free-text matcher against the registered candidates for older selectors such as `glm 5.3`. Report a sanitized error for unmapped or ambiguous selectors. The Prepare job records the resolved exact ID with the request. The Review job checks live model metadata for requested overrides before starting Pi. It uses the recorded ID on retries. Trusted configuration controls the default for bare `review` commands. The Digest writer continues to use its existing `model` configuration and catalog selection path.

The previous selector ranking uses the live catalog and can prefer a model with fewer suffix words. The YAML makes each family choice explicit and reproducible. Live metadata still reflects model availability, tool support, and context limits.

### Add completion to the PR conversation editor

Use a locally installed Chrome Manifest V3 extension with a content script scoped to the configured repository. GitHub can open a PR from the PR list without reloading the page. The script watches navigation and activates only in the PR Conversation new-comment editor. Support a sandbox repository match for local verification. GitHub provides the account mention picker. ToFaRev shows its dropdown after a supported handle and a space. [Chrome content scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts) · [Local extension installation](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)

The extension reads the public Caller workflow on the default branch. Check that the reusable workflow pin and `bot_ref` identify the expected repository and same full SHA. Then fetch that commit's `models.yaml`. Cache the validated mapping by SHA and check the caller pin when opening a PR. If the deployed mapping is unavailable, dismiss the ToFaRev menu and leave the editor usable. Reuse the registry rules and command definitions in the extension build. Bundle the extension code locally and fetch public configuration as data. Keep draft text local. [Chrome extension network requests](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests)

Show `review` and `help` after the handle. Suggest `model=` after `review`. Filter the family names and versioned aliases as the user types. Display the exact target next to a family, such as `glm` with `zai-org/GLM-5.4`. Insert the selected token at the caret and preserve focus. The user submits the draft through GitHub.

Saved replies provide reusable text. A content script supports the requested filtered choices and keyboard interaction inside the comment box.

### Publish trusted findings at verified diff lines

Keep the status comment as the conversation report, with the finding table, stable source links, coverage, and session link when available. Derive inline bodies from those same validated findings. Use the existing safe formatter for severity, problem, trigger, impact, and correction. The advisory review body links back to the full report. The status comment links to the GitHub review. [Example advisory review](https://github.com/srl-labs/containerlab/pull/3660#pullrequestreview-6181583064)

The Publish job reads GitHub's PR file patches while the current head and base match the recorded commits. Check the commits again after reading the patches. Match each validated finding to a changed line in an actual diff hunk. Use the GitHub patch path and `RIGHT` for additions or `LEFT` for deletions. Use the previous filename to check base-side evidence for a rename. If a location spans hunks, use a verified changed line inside the finding's range. Preserve the full range in its source link. [GitHub review comment anchors](https://docs.github.com/en/rest/pulls/comments#create-a-review-comment-for-a-pull-request)

Submit one GitHub review with `event: COMMENT`, `commit_id` set to the recorded head, and the validated inline comments. For stale comparisons, missing patches, and rejected anchors, use the conversation report with immutable commit links. If GitHub declines inline publication, show that status in the report. Preserve the existing report limits and partial-coverage notices. [Create a GitHub review](https://docs.github.com/en/rest/pulls/reviews#create-a-review-for-a-pull-request)

Keep workflow concurrency keyed by repository ID and trigger comment ID. Include those identifiers and the reviewed SHA in a hidden review marker. Find an existing review from the verified author before a create or after an ambiguous response. Reuse its ID and link. If recovery cannot confirm the write outcome, publish the summary and report the inline uncertainty. This prevents a blind second create.

The status comment can show evidence anywhere in the recorded source. A native inline thread gives maintainers a place to discuss a finding in Files changed.

### Tune and evaluate the Pi policy

In `prompts/containerlab-review.md`, tell Pi to trace shared state across `deploy`, `apply`, and `destroy` where relevant. Check the recorded previous behavior, defaults, and ownership. Include already-deployed topologies, upgrades, retries, and user-managed resources. Follow callers and guards before reporting a regression. Tie each finding to one root cause, a concrete trigger, its impact, and the smallest correction.

Retain the existing checks for performance, compatibility, documentation, topology schema, and repository standards. Keep each range response to the existing structured result schema. The status and session renderers produce readable Markdown from validated findings. Preserve repair, coverage tracking, and incremental findings across compaction.

Compare the current and revised policy through the same Pi build, exact model, reasoning effort, and recorded inputs. Add lifecycle cases to the existing evaluation set. Use Containerlab PR #3660 before and after its fixes as a reference case. At `e877272`, check for the shared-bridge upgrade regression and the change to existing OVS bridges. At `fe07ecd`, check that those two findings clear. Record misses, false positives, severity, and coverage with the model ID and policy hash. [Reference review](https://github.com/srl-labs/containerlab/pull/3660#pullrequestreview-6181583064) · [Fix commit](https://github.com/srl-labs/containerlab/commit/fe07ecded9fa)

## Risks / Trade-offs

- **Account and permission availability** → Production requires the agreed handle and a user credential that can write reviews in Containerlab. GitHub documents limits on fine-grained tokens for outside collaborators. Confirm repository access with the organization owner and test the scoped token in the sandbox. [Token limitations](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#fine-grained-personal-access-tokens-limitations)
- **GitHub changes its comment editor** → Verify keyboard interaction, focus, and navigation in Chrome on a live sandbox PR. Keep normal editing usable when the extension cannot find the composer.
- **Token Factory retires a model** → Report the selected ID and available choices without inference on a substitute. Update `models.yaml` and the Caller workflow pin together when promoting a new release.
- **GitHub omits diff hunks or the PR moves** → Preserve findings in the status comment with links to the recorded commits.

## Migration Plan

1. Prepare the machine account, numeric ID, avatar, and scoped repository token. Preserve the existing App credentials for rollback and active runs.
2. Verify a pinned ToFaRev build in a controlled repository. Exercise authorization, model selection, live completion, inline review, stale results, and publication recovery.
3. Generate the Containerlab Caller workflow for the verified full SHA. Preserve its configured allowlist, repository IDs, and session settings. Install the update through Containerlab's normal default-branch review process.
4. Publish rollout instructions for the local Chrome extension. Confirm the deployment resolves `model=glm` and a version-specific alias as shown in the menu.
5. To roll back, restore the previous Caller workflow, its SHA pin, and its App inputs. The extension follows the restored pin and hides suggestions if that revision lacks the registry.
