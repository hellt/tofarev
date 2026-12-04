# Source context

Preparation fetches public Git objects by the recorded base and head SHAs. `refs/pull/N/head` works for fork and same-repository pull requests. If the ref moves, preparation fetches the recorded object separately. It deepens shallow history when needed to find the merge base. If a recorded revision is unavailable, preparation fails.

The read-only snapshot includes `head/`, `base/` at the merge base, and the complete reviewable `diff.txt`. Git's inventory, diff, and text blobs are streamed into the snapshot. `manifest.json` records changed paths, line counts, and omissions. Preparation also writes the line counts to `locations.jsonl` for the Publish job.

Pi receives successive diff ranges with the source revisions and changed-path count. The `read` tool accepts a line offset and returns a byte offset for continuing through large files or individual lines. The `grep` and `glob` tools return continuation offsets for larger result sets. Findings retain their original file and line numbers. The publisher links to the recorded head or to the merge base for removed code.

Preparation reads regular UTF-8 files from Git objects. Symlinks, submodules, binary files, invalid UTF-8, and LFS pointers are recorded as omissions. Omitted changed files contribute to partial coverage. The review inspects source without checking out or executing PR code or tests.

`standards.json` points to the readable Karpathy and Ponytail rules from `.cursor/rules/` at the recorded target-base SHA. PR changes to these rules are review data. Missing rules are reported in coverage. Reruns preserve the recorded source revisions and record the policy hash used for the run.
