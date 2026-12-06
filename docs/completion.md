# Live ToFaRev completion in Chrome

The extension adds command and model suggestions to the new comment on a Containerlab PR's **Conversation** tab.

## Install locally

1. Install Node.js 24.20.0. In your ToFaRev checkout, run:

   ```sh
   npm ci --ignore-scripts
   npm run build:completion
   ```

2. Open `chrome://extensions` in Chrome 120 or later. Turn on **Developer mode**.
3. Select **Load unpacked** and choose `dist/chrome-extension` in your checkout.
4. Open or reload a Containerlab PR's **Conversation** tab.

[Chrome's unpacked extension instructions](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)

## Write a comment

Type `@tofarev` followed by a space. Choose `review` or `help`. After `review`, choose `model=`. Type part of a selector to filter the list. Each family shows the model ID it currently selects. The extension also accepts the existing `@tofarev-bot` prefix.

Use the arrow keys to highlight an option. Select it with Tab, Enter, or the pointer. Press Escape to dismiss the list. Submit the draft with GitHub's **Comment** button when ready.

## Use a sandbox

Build for the public sandbox repository that runs the Caller workflow. Pass the public ToFaRev repository that provides the reusable Bot workflow.

```sh
npm run build:completion -- OWNER/SANDBOX hellt/tofarev
```

Reload the unpacked extension in `chrome://extensions`. Open the sandbox PR. Follow the [live acceptance steps](smoke-test.md).

## Configuration and page access

The extension reads `.github/workflows/tofarev.yml` from the Caller's default branch when you open a PR. It verifies both SHA pins, then reads `models.yaml` at that ToFaRev commit. It keeps the verified mapping in memory. An unavailable or invalid pin or registry leaves the comment editor usable.

The content script watches navigation within the repository in the build. GitHub can open a PR without reloading the page. The script activates only on the PR Conversation tab and reads only its new-comment draft. The extension uses `raw.githubusercontent.com` to fetch the public Caller workflow and model registry. Draft text stays in the editor.
