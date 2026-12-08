---
title: "openlogos branch"
description: "Inspect and merge a base branch, or integrate archived proposal branches, with generated-file handling."
---

Run `openlogos branch status --format json` to inspect the current branch, resolved base, merge base and ahead/behind counts. Run `openlogos branch sync --base <ref> --format json` to merge that local ref and handle eligible generated files. Both commands accept `--base`.

The base is resolved from `--base`, `branch_sync.base_branch`, or the local reference to the remote default branch. Update your references before syncing if needed. The command neither fetches nor pushes and does not create branches.

Conflicts in code or specifications are left for manual resolution. Check the status and any remaining conflicts before continuing. See [Branch sync rules](/specs/branch-sync/).

## Integrate an archived proposal branch

On a release branch, `openlogos branch integrate <ref> [--expect-proposal <slug>]... [--abort-on-conflict] [--format json]` merges an archived proposal branch into the current branch (HEAD). Release assembly uses it to bring proposals in one by one, in archive order.

- **Source check first** (read-only, before any change): the source is rejected with `BRANCH_SOURCE_NOT_INTEGRABLE` (exit 1, nothing changed) when it contains an unarchived proposal (`active-proposal`), brings in no archived proposal (`no-archived-proposal`), brings in a proposal not listed by `--expect-proposal` (`unexpected-proposal`), lacks a listed one (`missing-expected-proposal`), or has changes after its last archive point (`unverified-tail`). Proposals are counted by their archive events in the source's own history, so a later cleanup of archive directories does not hide them.
- Generated files such as acceptance reports and the test result ledger: changes made only by the source are taken; files changed on both sides keep the current branch's version. The release's conclusion comes from release-level verification (`openlogos verify --release`). The registry is merged entry by entry, counters take the larger value, and the same number used for different content is a conflict.
- If the current branch is an ancestor of the source, it fast-forwards. Results: `integrated` (exit 0), `up-to-date` (exit 0), or `conflicts` (exit 2, listed in `data.conflicts[]`). Without `--abort-on-conflict`, the merge is left in place for you to resolve. With `--abort-on-conflict`, the merge is aborted and the branch, acceptance and delivery markers stay as before.

Do not use `branch integrate` to bring a release branch back into the main branch. Fast-forward the main branch to the deployed commit that passed production smoke instead. See [Branch sync rules](/specs/branch-sync/) §12.
