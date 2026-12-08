---
title: "openlogos change-lint"
description: Read-only delivery check for a change proposal's plan artifacts (proposal.md, tasks.md, deltas) — checks L0–L12, the same verdict merge uses for admission.
---

Check whether the active change proposal's plan artifacts — `proposal.md`, `tasks.md` and everything under `deltas/` — are fit to hand over. It is the **delivery gate** for the [`change-writer`](/skills/change-writer) skill: after writing the proposal, and again after writing all deltas, the producer must run it and only report "done" on exit 0.

`openlogos merge` runs the very same check as its admission step, so problems surface while you are still writing deltas instead of when the merge is refused.

The command is **read-only**: it writes no files, markers, guard or hashes and never changes the derived `proposal_step`. It is not a human confirmation point — anyone can run it at any time — and passing it does not authorize a merge.

## Synopsis

```bash
openlogos change-lint [--slug <slug>] [--format json]
```

Must be run from the project root.

## Options

| Option | Description |
|--------|-------------|
| `--slug <slug>` | Check this proposal. Without it, the `activeChange` from `logos/.openlogos-guard` is used. An empty or invalid value is rejected; it never falls back to the guard. |
| `--format json` | Print a JSON envelope: `data.slug`, `data.pass`, `data.plan_package`, `data.violations[]` (`code` / `path` / `message` / `fix_hint`) and, only when non-empty, `data.warnings[]`. |

## The checks (L0–L12)

| Check | What it verifies |
|-------|------------------|
| **L0** Plan package | `proposal.md` has every required section (Reason, Change Type, Scope, Deployment Impact, Summary, Decision Clarification), each unique, non-empty and free of template placeholders; `tasks.md` is filled consistently with the proposal |
| **L1** tasks structure | `tasks.md` parses into `## [delta]` / `## [code]` / `## [deploy]` sections |
| **L2** `[code]` heading | A proposal that needs code keeps an empty `## [code]` heading (slices are written after merge) |
| **L3** Test evidence | Code changes reference real test IDs at the right stage: a planned `deltas/test/` task, an actual test delta, or a proposal section headed exactly `## 复用测试 ID` (same heading in English projects) listing `- <ID> — <purpose>` lines whose IDs exist in merged specs. Placeholders such as `UT-Sxx-xx` or `TBD` do not count |
| **L4** Delta markers | Every `.md` delta has `ADDED` / `MODIFIED` / `REMOVED` (or `REMOVED-ITEMS`) markers, no leftover template text, and the composed result has no duplicate test IDs or malformed test tables. Body headings that would sink below H6 after re-leveling are reported as `delta_heading_too_deep` (with the section, heading, original and composed level, and how to fix it) |
| **L5** Deployment decision | `proposal.md` deployment impact and the `[deploy]` section agree; a proposal that needs deployment updates the deployment plan or cites a merged one |
| **L6** Delta paths | Every file under `deltas/` maps to a valid canonical target |
| **L7** UI declaration | GUI projects only: the UI/UX change declaration block is well-formed and matches the prototypes |
| **L8** ID conservation | Section anchors resolve to exactly one heading; structured IDs are not silently dropped |
| **L9** Downstream blockers | The same blocking reasons `next` / `status` would report (for example, missing real test IDs or the no-delta spec-complete marker) are surfaced now |
| **L10** Enterprise knowledge | Knowledge deltas and the knowledge IDs that scenarios reference are valid (only when the proposal touches knowledge) |
| **L11** Acceptance criteria | The *Acceptance Criteria* section is well-formed (a missing section is a warning) |
| **L12** Affected scenarios | The *Affected Scenarios* declaration is filled and refers to existing scenarios (a missing section is a warning) |

Checks scale with the stage: during planning, when no delta exists yet, the delta checks pass with nothing to inspect.

**Warnings** (decision-record reminders, change type vs. delta layers, SQL dialect pre-check skipped, some ID-conservation observations) are printed but never change the result or the exit code.

### Newer checks

| Code | Kind | Meaning |
|------|------|---------|
| `acceptance_criteria_missing` | warning | `proposal.md` has no *Acceptance Criteria* section |
| `acceptance_criteria_invalid` | violation | The *Acceptance Criteria* section is malformed |
| `affected_scenarios_missing` | warning | No *Affected Scenarios* section (with layered verification on, verify will fail) |
| `affected_scenarios_invalid` | violation | The declaration is unfilled or malformed, has an empty reason or a duplicate ID, or names a scenario that does not exist |
| `affected_scenarios_unknown` | warning | `assessment: unknown` (with layered verification on, verify will fail) |
| `affected_scenarios_without_delta` | warning | A declared scenario has no delta, so it does not enter the full tier's affected set |
| `main_path_invalid` / `main_path_over_limit` | warning | A *Main Path Cases* section is malformed or exceeds `verify.layered.main_path_max` |
| `delta_heading_too_deep` | violation (L4) | A delta body heading would go below H6; `openlogos merge` refuses it the same way |

`deployment_decision_conflict` (L5) also reads English *Deployment Impact* fields (Deployment required / Smoke required / Deployment reason). Valid deltas that are no longer rejected include JSON under `logos/resources/api/` without an `openapi` key, incremental SQL migrations (`ALTER TABLE` / `CREATE INDEX` plus rollback notes), and page prototypes with another registered module prefix.

## Exit codes

| Exit | Meaning | What to do |
|------|---------|------------|
| `0` | All checks passed | The artifacts may be handed over |
| `2` | Checks ran and found violations | Fix each violation as its "what's missing / where / what it should look like" lines say, then rerun until exit 0 |
| `1` | Operational error — the check could not run | Fix the environment: `not_initialized`, `no_active_proposal`, `slug_not_found`, `slug_invalid`, `module_unresolved`, `artifact_unreadable`, `baseline_commit_in_progress` |

## Example

```bash
openlogos change-lint --slug add-remember-me
```

```
change-lint: add-remember-me
  ✓ L0 Plan Package 完成合同
  ✓ L1 tasks.md 结构可解析
  ✓ L2 [code] 标题在场（空段占位合法）
  ✗ L3 [code_change_requires_real_test_ids]
      缺什么：…
      在哪补：logos/changes/add-remember-me/proposal.md
      补成什么样：…
  ✓ L4 delta 段标记与脱模板（2 个 .md delta）
  …
FAIL（9/10，1 项违规）
```

The check labels are currently printed in Chinese regardless of the project locale; the codes (`L3`, `code_change_requires_real_test_ids`) are stable.

## Related commands

- [`change`](/cli/change) — Create the proposal that change-lint checks
- [`merge`](/cli/merge) — Runs the same verdict as its admission step
- [`lint-specs`](/cli/lint-specs) — Structural check of the merged test specs
- [change-writer](/skills/change-writer) — The skill that must pass this gate before reporting completion
