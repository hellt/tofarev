# Tasks

## 1. Grouped model mappings

- [x] 1.1 Add and package the grouped `models.yaml`. Test duplicate selectors, invalid IDs, and `latest` values without a versioned entry.
- [x] 1.2 Resolve family names, versioned aliases, registered IDs, and legacy selectors against the registry. Test `glm`, `glm-5.3-flash`, and `glm 5.3`.
- [x] 1.3 Use the exact resolved ID in the Review job. Test provider availability, tool support, the trusted default, and failure without fallback.
- [x] 1.4 Refresh `docs/models.md` and its checked examples. Verify the docs tests and the existing Digest writer model tests.

## 2. Commands and publishing identity

- [x] 2.1 Update command parsing and admission for mentions, legacy review commands, and help. Test changed comments, bot authors, and unsupported events.
- [x] 2.2 Verify the machine account through `GET /user` before writes. Test wrong credentials, wrong numeric IDs, and trusted legacy App markers.
- [x] 2.3 Persist the resolved model with the request and render help from the registry. Test retry stability and the help path without inference.
- [x] 2.4 Update the Bot workflow, both caller generators, and the checked-in caller example. Verify equivalent filters, SHA pins, and credential isolation.
- [x] 2.5 Update request and installation docs for the new account and legacy recovery. Verify generated configuration works with the documented inputs.

## 3. Pi review policy

- [x] 3.1 Add the lifecycle and upgrade guidance to `prompts/containerlab-review.md`. Verify the actual Pi system prompt includes it.
- [x] 3.2 Request one structured result per diff range. Verify result repair, repeated compaction, partial progress, and the rendered final session in `test:pi`.
- [x] 3.3 Add evaluation cases for shared ownership and user-managed resources. Verify the scorer distinguishes expected, missed, duplicate, and unsupported findings.
- [x] 3.4 Document the policy comparison using identical Pi and model settings. Record the two expected findings and fixed revision from Containerlab PR #3660.

## 4. Conversation report and PR summary

- [x] 4.1 Publish findings only by updating the request's original conversation comment. Verify retries and older status markers.
- [x] 4.2 Carry a short prose PR summary across diff ranges and retain it in partial progress. Verify compaction and interruption.
- [x] 4.3 Render the TL;DR above source-linked findings. Verify empty findings, escaping, and the comment budget.
- [x] 4.4 Include the TL;DR with the validated result in the session export.
- [x] 4.5 Update review documentation and check the rendered report previews.

## 5. Live completion

- [x] 5.1 Load and cache a validated registry from the deployed SHA. Test a new pin, a mismatched pin, and unavailable configuration.
- [ ] 5.2 Implement the scoped Chrome dropdown and caret insertion. Test keys, clicks, focus, ordinary comments, navigation, and submission through GitHub.
- [x] 5.3 Document local extension installation and sandbox steps. Verify an unpacked build loads and includes only the expected configuration hosts and page scope.

## 6. End-to-end verification

- [x] 6.1 Run `npm run check`, `npm run test:pi`, `npm run test:e2e`, and `npm run test:container`. Run the Python caller generator tests.
- [ ] 6.2 In the sandbox, verify mention commands, `help`, and live completion. Verify the machine account, exact model, single conversation report with TL;DR, and retry behavior.
- [x] 6.3 Run the opt-in policy comparison on the same recorded inputs. Record findings, severity, coverage, model ID, and policy hash.
