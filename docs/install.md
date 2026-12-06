# Install and roll back ToFaRev

The runtime is a reusable GitHub Actions workflow. Each authorized comment starts Pi inside an isolated Docker container on a GitHub-hosted Ubuntu runner.

Publish the bot code and set up its GitHub account. Install the Caller workflow on Containerlab’s default branch. GitHub Actions builds the review container for each accepted review request.

## 1. Publish the bot code

Push this repository to a GitHub repository accessible to Containerlab Actions. Use a reviewed full 40-character commit SHA for both the reusable workflow invocation and its `bot_ref` input. Public visibility is simplest; private reusable workflows require GitHub's access configuration and the bot checkout must be accessible to the caller token. The supplied workflow assumes a publicly readable bot repository.

Run the checks in [runtime.md](runtime.md) before choosing the pinned commit. The reusable workflow builds the Dockerfile from that revision; it never checks out or executes the PR head.

Installing the caller workflow does **not** require npm or a local bot build. The Python generator in step 4 runs with `uv` and has no package dependencies. GitHub Actions handles the bot build.

For optional local development, use Node.js 24.20.0 and run:

```sh
npm ci --ignore-scripts
npm run build
```

This produces `dist/`. Keep generated build output out of Git; the runner rebuilds it from the pinned source. Publishing to npm or a container registry is not required by this workflow.

## 2. Set up the publishing account

Use the dedicated GitHub account `tofarev` with the approved Nebius avatar. Give it access to the target repository. Containerlab uses a classic personal access token with the `repo` scope. On eligible organization repositories, you can scope a fine-grained token to the target repository with **Pull requests: Read and write**. Set its expiration according to the organization’s policy. Verify the token in a controlled sandbox before production. [GitHub token setup and limits](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)

Get the account's numeric user ID from GitHub.

```sh
gh api users/tofarev --jq .id
```

## 3. Configure the Caller workflow repository

Add these entries in **Settings → Secrets and variables → Actions** for the target repository.

| Type | Name | Value |
| --- | --- | --- |
| Secret | `TOFAREV_BOT_TOKEN` | Publishing token for `tofarev` |
| Variable | `TOFAREV_BOT_USER_ID` | Numeric GitHub user ID of `tofarev` |
| Secret | `TOFAREV_API_KEY` | Nebius Token Factory key |
| Secret | `TOFAREV_PAGES_DEPLOY_KEY` | Pages deploy key when session sharing is enabled |

The generated Caller workflow puts the variable into trusted configuration as `botUserId`. Each GitHub write step receives the token as `TOFAREV_GITHUB_TOKEN`. ToFaRev verifies the token's identity through `GET /user`. Only the Review job receives the Token Factory key. [GitHub Actions secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets)

### Configure session Pages

The hosted installation uses [hellt/tofarev](https://github.com/hellt/tofarev/tree/gh-pages) and [hellt.github.io/tofarev](https://hellt.github.io/tofarev/). The dedicated Pages deploy key is stored as `TOFAREV_PAGES_DEPLOY_KEY` in Containerlab and forwarded by its caller.

For another installation:

1. Create an orphan `gh-pages` branch in the public Pages repository, containing an `index.html`, an empty `index.json` (`[]`), `.nojekyll`, and a copy of this repository's `.github/workflows/pages.yml`.
2. Under Settings → Pages, select **GitHub Actions**. Permit `gh-pages` in the `github-pages` environment's deployment branch rules.
3. Generate an SSH Ed25519 key pair. Add its public key under the Pages repository's Settings → Deploy keys with **Allow write access**. Store its private key as `TOFAREV_PAGES_DEPLOY_KEY` in the repository running reviews; forward that secret explicitly to the reusable workflow.
4. Set `sessionPages.repository` in trusted configuration if it differs from `hellt/tofarev`. Keep `shareSessions: true` to enable exports. The optional `sessionPages.intervalSeconds` setting controls live publication.

The Pages workflow must be present on `gh-pages`, because a push workflow is loaded from the pushed branch. Keeping the same file on `main` also allows manual dispatch. The publisher preserves the branch's deployment workflow and existing sessions. Anyone can read the resulting public transcripts, including inspected source excerpts. Exports persist independently of Actions artifacts.

## 4. Verify the model and generate the consumer workflow

Run the opt-in [model probe](evaluation.md) in an environment with the inference key. A secret stored on GitHub cannot be read back for local use. Complete the [sandbox checklist](smoke-test.md) before production rollout.

From your local ToFaRev checkout, generate the exact consumer YAML with [uv](https://docs.astral.sh/uv/getting-started/installation/):

```sh
uv run scripts/generate-workflow.py hellt/tofarev "$(git rev-parse HEAD)" > /tmp/tofarev.yml
```

This uses `hellt/tofarev` and the current checkout's full commit SHA. Ensure that commit is reviewed and pushed to the bot repository first. For a different bot repository or revision, replace the two arguments. The generator validates their format; it does not check whether the commit is published. Branch names such as `main` are rejected.

Install the generated file in Containerlab:

1. Review `/tmp/tofarev.yml`.
2. In a Containerlab checkout, copy it to `.github/workflows/tofarev.yml`, commit it, and push it through the repository's normal review process. Alternatively, use GitHub's **Add file → Create new file**, name it `.github/workflows/tofarev.yml`, and paste the generated YAML.
3. Get the file onto Containerlab's **default branch** (`main`). A workflow present only in a pull request will not receive these comment events.
4. Confirm the secrets and numeric user ID from step 3 are configured.
5. As an allowed user, submit `@tofarev review` in a new PR conversation comment. Check that the status comment names the model selected by `glm` from `models.yaml` or your trusted override. The review links to any inline findings under **Files changed**.

The [illustrative example](examples/containerlab-workflow.yml) uses dummy `owner/tofarev` and `aaaa…` values and must not be installed unchanged. You do not need to copy the bot source into Containerlab; the caller references the pinned workflow in the bot repository.

The generated caller uses `issue_comment: types: [created]`, a coarse author/PR/command gate and explicit secret forwarding. The reusable workflow performs the exact trimmed-command, human-author, repository name/ID and current-comment validation. The Caller workflow uses `contents: read` to check out ToFaRev. It uses the publishing token for GitHub writes. Repository Actions policy must permit the pinned actions/reusable workflow.

Reusable inputs:

| Input | Use |
| --- | --- |
| `bot_repository` | Repository containing this implementation; use public visibility |
| `bot_ref` | Full reviewed commit SHA, same as the `uses` pin |
| `trusted_config` | Trusted JSON with `botUserId` and any overrides. See [settings](configuration.md). |

Forward `TOFAREV_BOT_TOKEN` and `TOFAREV_API_KEY` explicitly. When session sharing is enabled, forward `TOFAREV_PAGES_DEPLOY_KEY`.

For live command and model suggestions in the GitHub comment editor, [load the Chrome extension](completion.md).

## 5. Migrate and roll back

Publish the new Bot workflow revision before updating both pins in Containerlab. Preserve Containerlab's existing allowlist and session settings. Keep the old `TOFAREV_APP_CLIENT_ID` and `TOFAREV_APP_PRIVATE_KEY` for current App-owned requests and rollback. Recover an incomplete App-owned request from its original workflow run.

To roll back, restore the previous Caller workflow with both old pins and the App credential inputs. To stop new requests, disable the Caller workflow. To revoke publication by the machine account, revoke `TOFAREV_BOT_TOKEN`. [Requests and recovery](requests.md)
