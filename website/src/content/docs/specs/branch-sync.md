---
title: "Branch sync"
description: "How branch_sync selects the base and handles generated files, and how branch integrate merges archived proposal branches into a release branch."
---

OpenLogos resolves the base once for each invocation, using `--base`, `branch_sync.base_branch`, or the locally recorded default branch of `origin`. `branch status` is read-only; `branch sync` performs the local merge.

Generated-file handling takes the base version for eligible regenerated artifacts such as shared verification results. `branch_sync.replace_paths` can add eligible paths in `logos/resources/verify/`. Protected baseline runs, baseline ledgers and deployment reports retain their normal merge rules.

Files already occupied by untracked or ignored content can cause a pre-merge refusal. Remaining code/spec conflicts are reported for manual resolution. This command does not settle shared identifiers.

## Integrating archived proposal branches (`branch integrate`)

```bash
openlogos branch integrate <ref> [--expect-proposal <slug>]... [--abort-on-conflict] [--format json]
```

Used for versioned team releases: on a release branch such as `release/<version>`, the dispatcher merges archived proposal branches into the current branch (HEAD) one at a time, in archive order. It does not read `branch_sync.base_branch` or the remote default branch; `<ref>` is the source branch.

**Source check.** Before taking any lock or starting a merge, the command reads git history only. It refuses with `BRANCH_SOURCE_NOT_INTEGRABLE` (exit code 1, nothing changed) at the first failing check:

1. `active-proposal` — the source still has an unarchived proposal directory under `logos/changes/`.
2. `no-archived-proposal` — the source brings in no archived proposal.
3. With `--expect-proposal` (repeatable): `unexpected-proposal` when it brings in a proposal not on the list; `missing-expected-proposal` when a listed proposal is neither brought in nor already archived on the target.
4. `unverified-tail` — the source has changes after its last archive commit (the archive point) that were never verified.

Proposals are counted by archive events in the source's own history (`A..B`, all parents), so a source that later cleaned up its archive directory is still checked correctly. When the target already contains the source, the result is `up-to-date`; a given `--expect-proposal` list must still be satisfied.

**Merging.** The rules mirror `branch sync`, with "keep the target" as the tie-breaker:

- Generated files on the replace list (acceptance reports, the test-results ledger, `branch_sync.replace_paths`): changes made only by the source are taken; files changed differently on both sides keep the target's version (`kept-target`, or `deleted` when the target does not have the path). A version's verdict comes from the release-level report written by `openlogos verify --release`, not from these files.
- `logos/logos-project.yaml` is merged entry by entry; counters take the larger value, and two proposals that took the same ID with different content are reported as a conflict.
- When the target is an ancestor of the source, the target fast-forwards. Preconditions, the module transaction lock, the untracked-file collision check and rollback on mid-way failure are the same as `branch sync`.

**Conflicts.** Without `--abort-on-conflict`, remaining conflicts stay in the working tree for the caller to resolve and commit (result `conflicts`, exit code 2). With it, the command collects the conflicts and aborts the merge, returning the branch to where it was; acceptance and delivery markers are left untouched. A rejected proposal goes back to its developer, who creates a fix proposal, syncs the release branch with `openlogos branch sync --base release/<version>`, verifies, archives, and reports the fix proposal name; the next attempt lists both proposals in `--expect-proposal`.

**Merging a release back into the main branch** does not use `branch integrate`. Take the commit S that was deployed and passed production smoke, check that the main branch is S or an ancestor of S, run `git merge --ff-only S`, and tag S.

JSON output (`data.commit`, `data.conflicts[]`, `BRANCH_SOURCE_NOT_INTEGRABLE` details) is described in [CLI JSON Output](/specs/cli-json-output#branch-integrate). `branch sync` and `branch status` are unchanged.
