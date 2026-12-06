# Model compatibility and prompt evaluation

These commands make paid Token Factory requests and are excluded from default tests. Use Node 24.20.0 and `npm ci --ignore-scripts` first. Keep the key in the environment; do not put it in a command argument or tracked file. The Containerlab Actions secret does not automatically make it available locally.

```sh
# With TOFAREV_API_KEY already exported in this shell:
TOFAREV_LIVE=1 npm run probe
TOFAREV_LIVE=1 npm run evaluate
# Run only one case:
TOFAREV_LIVE=1 npm run evaluate -- topology-schema
```

The probe checks model access in `/models` and runs the same Pi review path as the workflow with the fixed evaluation model `zai-org/GLM-5.3-Flash`. It requires a completed source tool call and a validated review. Expected output names that model with `modelAccess`, `toolCalling`, and `structuredResult` set to `true`. A missing opt-in or failed check produces a nonzero exit and a diagnostic that excludes credentials.

The evaluation set covers docs, schema, compatibility, simplicity, performance, and clean changes. It also checks shared bridge ownership after an upgrade and configuration changes to user-managed bridges. Synthetic snapshots use evaluation-only review standards. Production reviews use the recorded target-base rules.

The scorer reports expected, matched, and missed findings. It counts duplicate matches separately from unsupported findings. It also reports severity agreement and coverage. Matching uses fixture paths and evidence keywords. Use the full output for manual review when tuning the policy.

## Compare the two policies on Containerlab PR #3660

Build the Pi baseline in a separate checkout. From this checkout, run the comparison with the same Token Factory key. The script runs both policies with the same pinned Pi libraries, model ID, reasoning effort, and source snapshots.

By default, the comparison reviews the five changed bridge lifecycle paths tied to the reference findings. Pi can read the full recorded source. Coverage applies to the selected paths. Add `--full` after the baseline checkout path to review the entire PR diff.

```sh
baseline=$(mktemp -d)
git worktree add --detach "$baseline" f6c1dd3
(cd "$baseline" && npm ci --ignore-scripts && npm run build)
npm run build
mkdir -p .work
TOFAREV_LIVE=1 node scripts/compare-review-policies.mjs "$baseline" > .work/policy-comparison.json
git worktree remove --force "$baseline"
```

The comparison uses target base `a42374f8a602ef47b129c26af11a1df6017bc3bb`. Check findings, severity, and coverage for both recorded heads.

| Head | Evidence to check |
| --- | --- |
| `e877272b612291f1937cfee8c4d386aa91c9d83b` | Destroy can remove another lab's legacy-marked ports. Deploy changes forwarding on an existing OVS bridge by default. |
| `fe07ecded9fa1bfb73fc42e30835f261afb6dba6` | Both findings should clear. Review other findings against available source. |

Record the output model, policy hashes, and coverage with the findings. Check missed findings and false positives on both source revisions. [Reference review](https://github.com/srl-labs/containerlab/pull/3660#pullrequestreview-6181583064) · [Fix commit](https://github.com/srl-labs/containerlab/commit/fe07ecded9fa)

Use the full output to verify each finding against the recorded source. Model responses can vary between runs.

### Results from 2026-12-04

The comparison used `zai-org/GLM-5.3-Flash` with high reasoning effort. It ran each policy once per head. The full-diff baseline was stopped after 105 model calls. The completed comparison covered the five bridge lifecycle paths per revision.

| Policy | SHA-256 |
| --- | --- |
| Baseline | `39cdf99cc216cdb999121b9a88ca592925be281f13d235bc41b530c17cdbc3a4` |
| Revised | `e363b8072ca0834974844543006d8ba6615845818fd858b6865511c2b32839f5` |

| Head | Policy | Legacy port deletion | OVS forwarding default | Additional findings | Scoped coverage |
| --- | --- | --- | --- | --- | --- |
| `e877272` | Baseline | Missed | Missed | Two P3 | Complete |
| `e877272` | Revised | P2 | P3 | Two P4 | Complete |
| `fe07ecd` | Baseline | Absent | Absent | One P3 and one P4 | Complete |
| `fe07ecd` | Revised | Absent | Absent | Two P4 | Complete |

The revised policy identified cross-lab deletion through legacy port markers and persistent forwarding changes on an existing OVS bridge. Neither finding appeared at the fixed revision. [Reference review](https://github.com/srl-labs/containerlab/pull/3660#pullrequestreview-6181583064)

Additional findings received a source check. Their behavior and timing were assessed by reading code.

| Head and policy | Finding | Source check |
| --- | --- | --- |
| `e877272` baseline | P3 shared host bridge release | Release removes the lab's mark. The finding overstates the impact on attached ports because the deletion guard requires an empty bridge. [Release](https://github.com/srl-labs/containerlab/blob/e877272b612291f1937cfee8c4d386aa91c9d83b/nodes/bridge/lifecycle.go#L218-L239) · [Deletion guard](https://github.com/srl-labs/containerlab/blob/e877272b612291f1937cfee8c4d386aa91c9d83b/nodes/bridge/lifecycle.go#L320-L343) |
| Both heads, baseline | P3 port ownership lookup uses the netdev name | The deployment marker uses the configured interface name. The release lookup uses the netdev name. The mismatch remains possible when Linux keeps the generated name. [Name assignment](https://github.com/srl-labs/containerlab/blob/fe07ecded9fa1bfb73fc42e30835f261afb6dba6/links/link.go#L601-L618) · [Lookup](https://github.com/srl-labs/containerlab/blob/fe07ecded9fa1bfb73fc42e30835f261afb6dba6/nodes/bridge/lifecycle.go#L301-L312) |
| `e877272` revised | P4 removal of a user-created namespaced bridge | The deletion path checks whether the bridge is empty. It skips the creator check used by the host path. [Namespaced deletion](https://github.com/srl-labs/containerlab/blob/e877272b612291f1937cfee8c4d386aa91c9d83b/nodes/bridge/lifecycle.go#L306-L318) |
| `e877272` revised | P4 unmarked bridge after an OVS setup failure | The first revision creates and marks the bridge in separate calls. The fix moves the creation mark into the same transaction. [Before](https://github.com/srl-labs/containerlab/blob/e877272b612291f1937cfee8c4d386aa91c9d83b/nodes/ovs/ovs.go#L463-L488) · [After](https://github.com/srl-labs/containerlab/blob/fe07ecded9fa1bfb73fc42e30835f261afb6dba6/nodes/ovs/ovs.go#L574-L598) |
| `fe07ecd` baseline | P4 per-endpoint OVS process | The new port check calls OVS for each invocation. The performance impact was not measured. [Port check](https://github.com/srl-labs/containerlab/blob/fe07ecded9fa1bfb73fc42e30835f261afb6dba6/nodes/ovs/ovs.go#L203-L211) |
| `fe07ecd` revised | P4 duplicated lab user key | Both implementations compute the same hash. The finding describes a maintenance risk. [Linux key](https://github.com/srl-labs/containerlab/blob/fe07ecded9fa1bfb73fc42e30835f261afb6dba6/nodes/bridge/lifecycle.go#L114-L118) · [OVS key](https://github.com/srl-labs/containerlab/blob/fe07ecded9fa1bfb73fc42e30835f261afb6dba6/nodes/ovs/ovs.go#L544-L549) |
| `fe07ecd` revised | P4 failed OVS lookup treated as a missing port | The code groups these outcomes. The report classified this as an optional error-handling improvement and acknowledged the baseline behavior. [Lookup handling](https://github.com/srl-labs/containerlab/blob/fe07ecded9fa1bfb73fc42e30835f261afb6dba6/core/topology_reconcile.go#L1021-L1024) |

The revised policy incorrectly reported that the pre-fix snapshot omitted documentation. That snapshot included the bridge kind guides. The raw comparison JSON records the original coverage notes and evidence. [Bridge guide](https://github.com/srl-labs/containerlab/blob/e877272b612291f1937cfee8c4d386aa91c9d83b/docs/manual/kinds/bridge.md) · [OVS guide](https://github.com/srl-labs/containerlab/blob/e877272b612291f1937cfee8c4d386aa91c9d83b/docs/manual/kinds/ovs-bridge.md)
