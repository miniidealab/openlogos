---
title: "openlogos layered"
description: Layered verification — inspect, enable or disable proposal-level verification that runs only the relevant cases.
---

With **layered verification** on, proposal-level [`openlogos verify`](/cli/verify) no longer runs every case. It runs this proposal's cases plus the main-path cases (and, in the full tier, the affected scenarios). Full regression moves to the release-level run, [`openlogos verify --release`](/cli/verify#release-level-verification). It is off by default (`verify.layered.enabled` in `logos/logos.config.json`).

## Synopsis

```bash
openlogos layered status [--format json]
openlogos layered enable [--lite] [--format json]
openlogos layered disable [--format json]
```

Run from the project root.

## Two tiers

| Tier | Enable with | Proposal-level verify runs |
|------|-------------|----------------------------|
| Lite | `openlogos layered enable --lite` | This proposal's cases and the main-path cases. Affected scenarios are not evaluated. |
| Full | `openlogos layered enable` | Additionally, the cases of affected scenarios that have a delta (and scenarios declared to cover a changed shared path). |

- **Main-path cases** are listed in a `## Main Path Cases` (`## 主链路用例`) section of a test-case document: cases whose failure means the product is unusable (limit `verify.layered.main_path_max`, default 50).
- **Affected scenarios** are declared in the proposal's *Affected Scenarios* section (see [`change`](/cli/change)). In the full tier, a missing or invalid declaration, or an unusable proposal base, fails verify before any test runs (`layered_declaration_unusable`, `layered_base_ref_unavailable`); declare `shared_change: true` if you cannot bound the impact.
- With no active proposal, or with `shared_change: true`, verify still runs the full suite. An empty set fails (`layered_set_empty`).
- The case list reaches your test entry through `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`; the entry must narrow to it to save time — see [`select-tests`](/cli/select-tests).

## `layered status`

`openlogos layered status` is a **read-only self-check**: the effective config and tier, the main-path sections, whether the last proposal-level verify was narrowed, and a readiness list (blockers and notices). It runs no tests and writes nothing.

With `--format json`, `data.plan` previews the cases a proposal-level verify would run right now (`plan.eligible_test_ids`; for a multi-slice proposal only the current slice). `plan.gate_block` names a reason verify would fail before running, or is `null`. `data.release_debt` lists proposals on the current code line not yet covered by a release-level PASS on this platform.

When layered verification is on, self-testing before delivery should run only `plan.eligible_test_ids` — not the full suite, and not `openlogos verify` just to get the list.

## `layered enable` / `layered disable`

They only write `verify.layered.enabled` and the tier; nothing else in the config changes. `enable` refuses with `LAYERED_NOT_READY` when the config or main-path sections have blocking problems. Both refuse with `LAYERED_SYNC_REQUIRED` until `openlogos sync` has been run with the current CLI. `openlogos layered disable` restores the project's previous verification scope (module-scoped projects stay module-scoped).

Turning layered verification on or off **needs host approval**: in Claude Code and Cursor the host shows its native approval prompt for the command. Qoder, WorkBuddy, ZCode, Codex, OpenCode and other hosts reject it, so run it yourself in a terminal. A verbal "yes" in chat does not replace the prompt. `layered status` is not restricted.

## Related

- [`verify`](/cli/verify) — Proposal-level and release-level verification
- [`select-tests`](/cli/select-tests) — Let your test entry load only the listed files
- [`status`](/cli/status) — Shows the release-level reminder when layered verification is on
