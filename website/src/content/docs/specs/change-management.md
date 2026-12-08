---
title: Change Management
description: The Delta change management mechanism — change proposals, impact analysis, the delivery gate, one-call atomic merge, incremental amendment, slicing, and archival.
---

The Delta change management specification defines how OpenLogos projects handle feature iterations and bug fixes after the initial development cycle. Every change starts as a proposal, gets reviewed, then merges back into the main documents — ensuring traceability, auditability, and rollback capability.

## Core Principles

1. **Never modify main documents directly** — every change starts as a proposal in `logos/changes/`
2. **Impact analysis first** — `proposal.md` must clearly scope the change and its deployment impact
3. **Propagate on demand** — not every change requires a full-chain update; only affected layers are updated
4. **Traceable deployment** — a proposal that needs deployment carries a deployment task and smoke plan
5. **Archive for history** — completed changes are archived, preserving a full audit trail
6. **One active proposal at a time** — while an unarchived proposal holds the guard, `openlogos change` refuses to create another

## Lifecycle States

Change management is activated when a module transitions from `initial` to `launched` (via `openlogos launch`). During the initial development cycle, changes flow through the phase progression without proposals.

| Lifecycle | Behavior |
|-----------|----------|
| `initial` | Follow Phase 1 → 2 → 3 progression freely, no proposals needed |
| `launched` | Changes to version-controlled code and specs require a proposal via `openlogos change <slug>` |

## Directory Structure

```
logos/
├── resources/                    # Main documents (current "source of truth")
│
└── changes/                      # Change proposal workspace
    ├── add-remember-me/          # An active change proposal
    │   ├── proposal.md           # Change description + impact analysis
    │   ├── tasks.md              # Task checklist ([delta] / [code] / [deploy])
    │   ├── deltas/               # Delta files (incremental modifications)
    │   │   ├── prd/
    │   │   ├── api/
    │   │   ├── database/
    │   │   └── scenario/
    │   ├── SPEC_MERGED           # Written by openlogos merge (last step)
    │   └── TEST_SLICE_MANIFEST.json  # Written by openlogos slice plan
    │
    └── archive/                  # Completed change history (audit only)
        └── 20261012-1430-add-remember-me/
```

## Guard Mechanism

`openlogos change` writes `logos/.openlogos-guard`, which names the active proposal; `openlogos archive` removes it.

- **Guard exists** → the AI may modify code and specs, but only within the proposal's scope
- **No guard** → in a launched project, writing protected content is refused; run `openlogos change <slug>` first

### What the guard protects

Since 0.16.0 the guard protects **content that goes into version control**, not a list of command words. In a launched git project with no active proposal:

- **Protected**: tracked files, new files that are not git-ignored, and everything under `logos/resources/` (even if ignored). Ignore-rule sources (every `.gitignore`, `.git/info/exclude`), `logos/logos.config.json`, git metadata and the guard's own state can never be exempted.
- **Not protected**: untracked files that git ignores — dependencies, build output, logs and caches — and paths listed in `guard.exempt`. Writing them needs no proposal.
- **Edit / Write tools** are judged before they run. **Bash / PowerShell** get a light pre-check (blocked only when the write target is known and protected) and an **after-execution content comparison**: if protected content changed without a proposal, the guard reports the changed files and a restore command.
- Standalone `git` and `openlogos` invocations are not reported.

The full contract, including host-specific behavior, is in [PreToolUse Guard](/specs/pretooluse-guard).

### Changing the protection scope

Use the scope commands instead of editing `.gitignore` or `logos/logos.config.json` by hand:

```bash
openlogos ignore add|remove|list <pattern>   # managed block in .gitignore
openlogos exempt add|remove|list <path>      # guard.exempt: committed paths that need no proposal
```

`add` / `remove` change what the guard protects, so they **must be approved by the user in the host's native permission prompt** (`list` is unrestricted). A verbal "yes" in the conversation is not approval. If the current permission mode cannot show a prompt, run the command yourself in the terminal (`! <command>` in Claude Code) or switch to the default permission mode. The standing authorization of `--auto` does not cover these commands. See [`openlogos ignore` / `openlogos exempt`](/cli/ignore-exempt).

### Deployment approval commands are human-only

Two deployment commands from the [environment registry](/specs/environments) are restricted in the same way, in every lifecycle and proposal state (an active proposal does not lift the restriction):

- `openlogos approve …` in any form (including `--help`) — it writes a deployment approval;
- `openlogos deploy … --force-promote "<reason>"` — it skips the promotion check. A plain `openlogos deploy` without `--force-promote` is not restricted.

Each must be a standalone call (only a `cd <dir> &&` prefix is allowed); combined with any other command it is blocked. In Claude Code's `default` / `acceptEdits` mode the host shows its own prompt for that exact call; in other permission modes or unattended runs the call is blocked — run it yourself in the terminal. Cursor asks through `beforeShellExecution`. A driver such as RunLogos must never approve these prompts on the user's behalf.

`openlogos accept` (since 0.16.25), which records manual smoke-acceptance results, is restricted the same way in every form. The ZCode, Qoder and WorkBuddy adapters always reject it, before any early allow.

### A gated environment registry

`logos/environments.yaml` is normally a built-in exemption (operations config). Once it contains a `promote_from`, `require_approval` or `require_release_pass` field name — or a `manual_acceptance` field — it becomes the source of gate policy: the exemption and `guard.exempt` no longer apply, an active proposal is no reason to allow it, and an AI's edits, shell writes, moves or deletes of the file go through the host's native approval (blocked when the host cannot prompt). Since 0.16.46, shell commands that only **read** the registry (queries with `2>/dev/null` or `2>&1`, a `grep` whose search word contains `cp` or `>`) are no longer mistaken for writes. See [`openlogos ignore` / `openlogos exempt`](/cli/ignore-exempt#the-environment-registry-logosenvironmentsyaml).

Known limitation: the ZCode, Qoder and WorkBuddy adapters do not enforce the `approve` / `--force-promote` restrictions or the gated-registry protection yet; with those hosts, keep approvals in your own terminal.

### Merged targets are changed only through deltas

Since 0.16.43, after a proposal is merged (`SPEC_MERGED` exists) and before it is archived, the merge targets listed in `SPEC_MERGED` — including root `spec/` and `skills/`, not just `logos/resources/` — may only change through this proposal's `deltas/`, landed by an incremental `openlogos merge <slug>`. The Claude Code, ZCode, Qoder and WorkBuddy guards refuse direct writes to them and name the delta file to edit instead; Bash writes and Cursor edits are reported after the fact. See [Amending a merged proposal](#amending-a-merged-proposal).

## Two-tier Authorization

- **Semi-auto (default)** — `openlogos merge`, `openlogos verify`, deployment, `openlogos smoke`, `openlogos archive` and `git push` are human confirmation points. The AI runs them only when the user explicitly asks; "finish the flow" style phrasing is not authorization.
- **Full-auto (`openlogos next --auto`)** — choosing `--auto` is a standing authorization for the whole proposal: skippable flow gates are auto-passed and verify, deployment, smoke, archive and `git push` run without step-by-step confirmation. Every auto-pass is appended to `GATE_AUTO_PASSED`.
- **Hard red line (every mode)** — `gate:implement:loop-exhausted`: code that hit the iteration limit without passing tests is never released, even under `--auto`.
- **Hard red line (every mode)** — the target environment requires approval and this version has not been approved, or its promotion check has not been met (`DEPLOY_APPROVAL_REQUIRED` / `DEPLOY_PROMOTION_UNVERIFIED`): the deployment stops at "waiting for approval" or "promotion not met" and continues once a person approves and the flow is driven again. The AI must not run `openlogos approve` itself, add `--force-promote` to skip the promotion check, switch environment or version, deploy by hand or with `deploy-done`, or edit a gated `logos/environments.yaml` to switch the gate off.
- **Hard red line (every mode)** — the target environment requires a release-level pass (`require_release_pass: true`) and the commit has none on this platform (`DEPLOY_RELEASE_UNVERIFIED`): there is no bypass flag, and `--force-promote` does not skip it. The only way through is a real passing `openlogos verify --release` on that commit (authorized like any verify); the AI must not edit `require_release_pass`, switch environment or version, deploy by hand or with `deploy-done`, or forge release-level run records.
- **Hard red line (every mode)** — smoke is "waiting for manual acceptance" with unrecorded manual cases (`gate.result=PENDING`, residency state `awaiting-manual-acceptance`): only a person records manual results. The AI must not run `openlogos accept` in any form, edit `manual_acceptance` in the registry, or fake smoke results for manual cases.
- **Hard red line (every mode)** — external environment definitions (`OPENLOGOS_EXTERNAL_ENVIRONMENTS`) can only be provided by the executor that dispatched the deployment (for example a RunLogos Team executor). The AI must not set or change that variable, or create, edit or replace the definition file, and must not use it to change the deployment target or skip approval, promotion, release-level or manual acceptance gates.

The AI commits automatically (and tells the user) after merge, after code, and after archive. See [`openlogos next`](/cli/next).

## File Specifications

### proposal.md

`openlogos change` writes the full template; fill it in place, section by section, rather than rewriting it. The required sections are checked by `openlogos change-lint` (L0): Reason, Change Type, Scope, Deployment Impact, Summary and Decision Clarification. The template also has an optional Minimal Implementation Rationale and a UI/UX Change Declaration block (checked by L7 in GUI projects).

- **Deployment Impact** is the proposal-level deployment decision. "No deployment" means no `[deploy]` section; "deployment required" means a `[deploy]` section and a deployment-plan update (or a citation of a merged plan). Since 0.16.45 the English labels (`Deployment required` / `Smoke required` / `Deployment reason`) are read just like the Chinese ones; saying "no deployment" while keeping a `[deploy]` section is reported as `deployment_decision_conflict`.
- **Default deployment environment** — when the [environment registry](/specs/environments) sets `proposal_default_env`, new proposals need deployment to that environment by default, docs-only and spec-only proposals included (since 0.16.45). `openlogos change` pre-fills Deployment Impact (deployment required, the affected environment, a reason placeholder with the environment id) and the `[deploy]` section. Only the user's explicit words ("no deployment this time", or another environment) override it; the AI deciding a deployment is unnecessary does not. Without an applicable default the template is unchanged.
- **Decision Clarification** holds an `openlogos/clarification@1` block covering five impacts — `data`, `compatibility`, `security_privacy`, `public_release`, `external_commitment` — and the decisions the user made. Deployment and public release are decided separately. The block is a record for people, not a hard gate. See [`openlogos change`](/cli/change#decision-clarification-clarification1).

#### Acceptance Criteria

Since 0.16.24 the template has an **Acceptance Criteria** section between Decision Clarification and Summary, so the user sees at plan approval what the verification needs. All three fields must be filled (write "none" when empty):

- **Automated acceptance environment requirements** — the machine conditions the automated cases need, written as backtick entries that are expected to land in `verify.requirements`: `` `env:<NAME>` `` (variable name only), `` `command:<name>` `` (a command on `PATH`), `` `check:<name>` `` (a condition confirmed by a check command). The `[code]` tasks must write them into `logos/logos.config.json`; `openlogos verify` reconciles them before running anything and fails with `acceptance_requirement_undeclared` if one is missing.
- **Platform-limited cases** — case IDs that only run on certain platforms, identities or capabilities; when the condition does not hold they report a platform skip reason.
- **Acceptance that needs a person** — new or changed `[manual]` UT / ST / SMOKE cases and the environment with manual acceptance enabled where they will be run at smoke time.

A missing section is a warning (`acceptance_criteria_missing`); missing, empty, placeholder or malformed fields are a violation (`acceptance_criteria_invalid`). See [Test Results](/specs/test-results).

#### Affected Scenarios

Since 0.16.27 the template has an **Affected Scenarios** section after Acceptance Criteria — a fenced YAML block saying which existing scenarios this proposal's deltas touch:

```yaml
schema: openlogos/affected-scenarios@1
assessment: assessed         # pending (not filled) | assessed | unknown
shared_change: false         # true = run every case in this proposal-level verify
scenarios:
  - id: S13
    reason: changes the verify gate verdict that S13's result-reading cases depend on
```

- **Declare only scenarios with a delta** — the proposal changes the scenario document, or adds, changes or removes cases in its test-case document. A declared scenario without a delta gets the warning `affected_scenarios_without_delta` and no extra cases are run for it.
- **`shared_change: true`** means the author wants this proposal-level verify to run all cases (full tier only). Use it when a shared module changed and the blast radius is unclear. Dependency upgrades and build or test configuration changes do not need it.
- **`assessment: unknown`** is legal but is not the way to say "not sure": with layered verification on it fails the verify. Write `assessed` with `shared_change: true` instead.
- **change-lint**: a missing section and `unknown` are warnings (`affected_scenarios_missing`, `affected_scenarios_unknown`); `pending`, a malformed block, an empty reason, a duplicate or an unknown scenario are a violation (`affected_scenarios_invalid`).
- **How verify uses it** (only when layered verification is enabled): the **lite** tier (`openlogos layered enable --lite`) ignores the section and runs only this proposal's cases plus the main-path cases. The **full** tier adds the scenarios that have a delta plus scenarios covered by `verify.layered.shared_paths`; there, an unusable declaration (missing, malformed, `unknown`, unknown scenario) fails the proposal-level verify before any test runs (`layered_declaration_unusable`, since 0.16.39), and an unusable proposal start point fails with `layered_base_ref_unavailable` — unless `shared_change: true` is declared.

Projects without layered verification do not read the section. See [Test Results](/specs/test-results).

### tasks.md

```markdown
# Implementation Tasks

## [delta] Spec Changes
- [ ] Output delta file to deltas/prd/1-product-requirements/ — Update requirements
- [ ] Output delta file to deltas/api/ — Update API YAML

## [code] Code Implementation

## [deploy] Deployment
- [ ] Deploy to staging
```

- `## [delta]` — one task per delta file. All checked → `ready-to-merge`
- `## [code]` — **left empty during planning**. After merge, `slice-planner` writes the slices through `openlogos slice plan --file <slices.json>`, together with `TEST_SLICE_MANIFEST.json`
- `## [deploy]` — only when the proposal requires deployment
- A code-only proposal has no `[delta]` but keeps the empty `## [code]` heading, and still runs a no-delta `openlogos merge`
- Do not add verify/acceptance tasks — `openlogos verify` is a separate CLI step

See [tasks.md Format](/specs/tasks-spec).

### deltas/ Directory

Delta files use tagged sections:

```markdown
## ADDED — [New Content Title]
[Complete new content]

## MODIFIED — [Existing Section Title]
[Complete content of the whole section]

## REMOVED — [Removed Section Title]
[Reason for removal]
```

- The heading is the **section anchor** and must match exactly one section in the target; use `Parent > Child` or `Title [2]` when a heading repeats.
- `MODIFIED` replaces the section up to the next heading of the same or higher level — write one block per section when rewriting several.
- Unchanged structured IDs in a `MODIFIED` section must be carried over; partial removal is `MODIFIED` (remaining content) + `REMOVED-ITEMS` (naming removed IDs).
- **Body headings are relocated.** If the shallowest body heading is shallower than one level below the section heading, all body headings shift down so it lands there, keeping relative levels (a top-level `ADDED` section composes as H2, so its body starts at H3). Nothing may end deeper than H6, so a top-level `ADDED` body may span at most 3 heading levels. Going past H6 is reported by `openlogos change-lint` as `delta_heading_too_deep` (exit 2) and refused by `merge` (since 0.16.49). Lifting all headings does not help — lift only the too-deep ones, or turn them into bold paragraph titles. Do not `ADDED` a child under an H6 section.
- **A new whole Markdown document** can be written two ways: a **whole-file envelope** — first line `## ADDED — <target path>（新文件，整文件）` (the control-line suffix is the same in every locale), followed by the final bytes, headings kept as written (only accepted while the target does not exist) — or a **section `ADDED`** whose heading is the document title (do not repeat that title inside the section).
- Non-Markdown targets use the whole-file control line. Under `api/`, a `.json` without an `openapi` field is plain JSON (only duplicate keys and syntax are checked); under `database/`, a `.sql` with only `ALTER TABLE` / `CREATE INDEX` statements is an incremental migration, written as a separate new file with migration and rollback notes (since 0.16.38).

The delta tree mirrors the main documents and nested paths are preserved:

| Delta path | Corresponds to |
|-----------|----------------|
| `deltas/prd/` | `logos/resources/prd/` |
| `deltas/api/` | `logos/resources/api/` |
| `deltas/database/` | `logos/resources/database/` |
| `deltas/scenario/` | `logos/resources/scenario/` |
| `deltas/test/` | `logos/resources/test/` |

## Change Workflow

```
1. Create the proposal (CLI)
   └── openlogos change <slug>  → proposal.md + tasks.md + deltas/, writes the guard

2. Write the plan (change-writer)
   └── Fill proposal.md (incl. decision clarification) and tasks.md ([delta] / [deploy], empty [code])
   └── GUI projects: produce UI prototypes now, so the plan is approved with the UI in view
   └── openlogos change-lint → must exit 0
   └── plan-exit gate: the user approves the plan

3. Write deltas (change-writer)
   └── One delta per [delta] task, check each off → ready-to-merge
   └── openlogos change-lint → must exit 0
   └── spec-exit gate: review deltas, authorize the merge

4. Merge (CLI, human confirmation point)
   └── openlogos merge <slug>
   └── One call: admission (= change-lint) → compose by section anchor → atomic write
       → SPEC_MERGED (with test_change_set) written last. All or nothing.
   └── AI commits the spec changes using the spec commit list (git add -f -- <list>)

5. Plan slices (slice-planner)
   └── slices.json → openlogos slice plan --file slices.json
   └── Writes [code] + TEST_SLICE_MANIFEST.json
   └── slice-exit gate: the user approves the slicing

6. Implement (code-implementor)
   └── Slice by slice: business code + tests + OpenLogos reporter; AI commits code

7. Verify (CLI, human confirmation point) — Gate 3.6
   └── openlogos verify → VERIFY_PASS / VERIFY_FAIL

8. Deliver (only when the proposal requires deployment)
   └── Deploy per the deployment plan (human confirmation point)
   └── openlogos deploy-done (Gate 3.7) → openlogos smoke (Gate 3.8)

9. Archive (CLI, human confirmation point)
   └── openlogos archive <slug> → moves to archive/, removes the guard; AI commits
   └── git push (human confirmation point)
```

### Amending a merged proposal

If the deltas need to change after step 4, edit them and run `openlogos merge <slug>` again. The command amends incrementally from the recorded merge baseline (`result:"amended"`), clears `VERIFY_*` / `DEPLOY_DONE` / `SMOKE_*` so the amended spec is verified again, and leaves `[code]` and the slice approval alone. `openlogos status --format json` shows the pending state as `spec_amend`. See [`openlogos merge`](/cli/merge).

**Change only the delta after merge.** Until the proposal is archived, never edit a merge target directly, and never "edit both the delta and the main document" (the guard refuses it, see [above](#merged-targets-are-changed-only-through-deltas)). If you need new content for a self-test, change the delta and test after the incremental merge has landed. If a merged target was already edited directly (drift), since 0.16.43:

- edits that are byte-for-byte identical to the new delta's merge result are **adopted** by a plain `openlogos merge <slug>`; `status` reports them as `drift_adoptable` / `drift_blocked` under `spec_amend`;
- other edits make the amendment refuse with `MERGE_AMEND_DRIFT`. Run `openlogos merge <slug> --restore-drift`: it saves the direct edits as patches under `reviews/drift/` in the proposal directory, then rewrites the target from the delta (`drift-restored`); what to do with the patches is decided in review. If the target is saved again while it is being rewritten, the command returns `MERGE_AMEND_DRIFT_CHANGED`. `--restore-drift` falls under the same authorization as `merge`.

### Committing merged specs: the spec commit list

A project may git-ignore spec directories such as `logos/resources/`, so `git add -u` or `git add .` would silently leave newly merged files out of the commit. Since 0.16.47, a successful `openlogos merge` returns the **spec commit list** (JSON `commit_paths`; text output adds a `git add -f -- <list>` line). It covers the written targets, targets restored on withdrawal, adopted or restored drift targets, `logos/logos-project.yaml` when the resource index or decision counter changed, and committed prototype assets.

- The AI stages exactly that list with `git add -f -- <list>`; other tracked files that belong in the commit (such as records in the proposal directory) are added one by one with `git add -u -- <path>`.
- Never run a path-less `git add -u` / `git add .` — it would sweep unrelated changes into the spec commit. Do not edit `.gitignore` or force-add ignored files outside the list.
- If the run is interrupted after the merge landed but before staging, running `openlogos merge <slug>` again returns `already-merged` with the same list. Files edited after the merge are listed in `commit_paths_edited` — check them before committing.

## The Launched Flow

Under the launched flow (see the [Flow Specification](/specs/flow-spec)), the lifecycle is a seven-subflow pipeline:

```
plan → spec → merge → slice → implement → deliver → close
```

| Subflow | Nodes | Exit gate | Notes |
|---------|-------|-----------|-------|
| **plan** | `write-proposal`, `write-tasks` | `plan-exit` (human, skippable) | `write-tasks` produces `[delta]` / `[deploy]` only — **no `[code]`** |
| **spec** | `write-delta` | `spec-exit` (human, skippable) | `when: delta_required`; review deltas + authorize merge |
| **merge** | `generate-merge-prompt`, `apply-merge` | — | One `openlogos merge` call completes the subflow by writing `SPEC_MERGED` (the first node id is historical). Pure-code proposals run a no-delta merge |
| **slice** | `plan-slices` (slice-planner) | `slice-exit` (human, skippable) | `when: code_required`; slices against the **merged** spec + real test IDs |
| **implement** | `code`, `verify` | — | Slice loop active by default (`until: code_slices_green`, `max_iters: 30`) |
| **deliver** | `deploy`, `smoke` | `deliver-entry` (human, skippable) | Deployment decided at the **proposal level** |
| **close** | `archive` | — | — |

- **`[code]` slicing happens after merge.** It is cut against real merged specs and fixed test IDs, not guessed against a draft. Slices filled in early are reset by `openlogos merge` (backed up to `CODE_AUTORESET`).
- **No-delta still has spec-complete.** A pure-code proposal runs `openlogos merge <slug>`, which writes `SPEC_MERGED` with `type:"no_delta_spec_complete"`. Until then `next` / `status` report `spec-complete-required`; afterwards, missing real test IDs report `test-id-required`.
- **Deployment is a proposal-level decision.** `deployment_required` / `smoke_required` come from the proposal's Deployment Impact plus the `[deploy]` section, never from module defaults.

The residency states `ready-to-delta` (at `plan-exit`), `ready-to-merge` (at `spec-exit`) and `ready-to-implement` (at `slice-exit`) express where the flow waits; see [`openlogos status`](/cli/status#proposal-steps).

## Change Propagation Rules

| Change Type | Minimum Update Scope | Description |
|------------|---------------------|-------------|
| Requirements-level | Full chain | Requirements changed — all downstream may be affected |
| Design-level | Prototypes + scenarios + API/DB + orchestration + code | Requirements unchanged, implementation approach adjusted |
| Interface-level | API/DB + orchestration + code | Design unchanged, interface details adjusted |
| Code-level fix | Code + re-verification | Bug fix, no design changes involved |

## Git Integration

- Each change proposal maps to a Git branch: `change/{change-name}`
- Spec commits after merge (staged from the [spec commit list](#committing-merged-specs-the-spec-commit-list)), code commits after implementation, and the archive commit are made by the AI automatically; `git push` is a human confirmation point
- `logos/changes/archive/` provides the change history; it is audit-only and never used to reconstruct main documents
- CI can recognise archive-only commits as lifecycle bookkeeping with [`openlogos impact`](/cli/impact)

## CLI Commands

```bash
openlogos change add-remember-me            # Create change proposal + guard
openlogos change-lint                       # Delivery check (exit 0 required)
openlogos merge add-remember-me             # One-call atomic merge / incremental amendment
openlogos merge add-remember-me --restore-drift  # Save direct edits as patches, rewrite from the delta
openlogos slice plan --file slices.json     # Write [code] slices + TEST_SLICE_MANIFEST.json
openlogos verify                            # Gate 3.6
openlogos archive add-remember-me           # Archive completed change
```

## Related Skills

| Skill | Role |
|-------|------|
| [`change-writer`](/skills/change-writer) | Fills `proposal.md` and `tasks.md`, writes deltas, and must pass `openlogos change-lint` before reporting completion |
| [`merge-executor`](/skills/merge-executor) | Read-only review before the merge is authorized, failure diagnosis and delta repair, post-merge ID count and commit handoff |
| [`slice-planner`](/skills/slice-planner) | Plans `[code]` slices after merge and writes them via `openlogos slice plan` |
| [`code-implementor`](/skills/code-implementor) | Implements the approved slices with tests and the OpenLogos reporter |
