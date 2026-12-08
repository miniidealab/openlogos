---
title: "openlogos history"
description: "Query verification and smoke runs by run ID."
---

Each verify or smoke run that reaches execution can write a structured history record. Use `openlogos history list --kind smoke --slug <slug> --result fail --format json` to filter newest first, and `openlogos history show <run_id> --format json` to inspect one run and locate available artifacts. `--module` filters by module, `--level proposal|release` and `--commit <sha>` filter verify runs, and `--limit` defaults to 20.

The index lives in `logos/resources/verify/history/`; if a proposal was active, its full records usually move with the proposal on archive. When a clone has only the index, the command still returns structured details and identifies unavailable evidence.

Reports and free-form evidence are included in proposal history by default. Set `verify.history.raw_in_proposal: false` before running to keep that new history evidence in the local runtime directory. Existing shared reports and result paths remain separate.

## Release-level runs

Every verify record carries `level` (`proposal` or `release`) and `platform` (for example `darwin-arm64`). Use `openlogos history list --level release --commit <sha>` to see the release-level runs (`openlogos verify --release`) for a commit; `--commit` matches a commit prefix. A release-level record has no proposal, its `commit.head` is the commit fixed before the run, and `commit.dirty` is false. To decide whether a commit can be released, use `openlogos verify --release --check --commit <sha>`; do not look for any PASS record yourself. For multiple target platforms, check the latest conclusive run on each platform.

Records may also carry `flaky_ids` (cases that passed on rerun, see [`verify`](/cli/verify)), a `layers` summary for layered runs, and `inputs_dirty` (whether the business working tree had changes). Runs that failed in a pre-check and executed nothing have `result_source: "none"`.
