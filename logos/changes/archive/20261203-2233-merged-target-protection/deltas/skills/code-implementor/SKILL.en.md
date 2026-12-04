## ADDED — After merge, change specs only through deltas (merged-target-protection)

After the proposal is merged (the proposal directory has `SPEC_MERGED`) and before it is archived, the merged targets listed in `SPEC_MERGED`'s `merge_baseline.targets[].path` — including root `spec/` and `skills/`, not only `logos/resources/` — may only be changed through the matching delta under this proposal's `deltas/`, written by the incremental merge (`openlogos merge <slug>`).

- Do not edit those main documents directly, and do not "edit both the delta and the main document". The guard rejects such writes; writes through Bash are reported by the post-check.
- When a self-test needs the new content, change the delta and test after the incremental merge writes it; do not edit the main document temporarily for testing.
- If they were already edited directly: edits identical to the new delta's merge result are adopted by a plain merge; for the rest, run `openlogos merge <slug> --restore-drift` to save the edits as a patch under `reviews/drift/` and rewrite from the delta; the review decides what to do with the patch.
