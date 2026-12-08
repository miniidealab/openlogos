---
title: test-writer
description: Design unit test and scenario test cases before code generation.
---

Based on sequence diagrams, API specifications, and DB constraints, design unit test cases and scenario test cases for each business scenario. Applicable to all project types (API services, CLI tools, frontend applications, libraries), this is a **mandatory prerequisite step** before code generation.

## Phase & Trigger

- **Phase**: Phase 3 — HOW (Implementation), Step 3a
- **Trigger conditions**:
  - User requests test case or test plan design
  - User mentions "Phase 3 Step 3", "Step 3a", "test-first"
  - Sequence diagrams exist and tests are needed before writing code

## Prerequisites

- Sequence diagrams in `logos/resources/prd/3-technical-plan/2-scenario-implementation/` (required)
- API specs in `logos/resources/api/` (if present)
- DB DDL in `logos/resources/database/` (if present)
- Requirements documents in `logos/resources/prd/1-product-requirements/` (for AC tracing)

**Cannot be skipped** regardless of project type.

## What It Does

1. Extract unit test cases from API field constraints (type, format, length, enum)
2. Extract unit test cases from DB constraints (UNIQUE, CHECK, NOT NULL, FK)
3. Extract unit test cases from business rules and EX exception cases
4. Extract scenario test cases from sequence diagram Step sequences (happy path)
5. Extract scenario test cases from EX exception cases (exception paths)
6. Reverse-validate coverage against Phase 1/2 acceptance criteria
7. Build a table that traces each acceptance criterion to its test cases
8. Mark cases that need a person as `[manual]`, list the machine requirements of the automated ones, and propose main-path cases

## Test Case ID Convention

| Type | Format | Example |
|------|--------|---------|
| Unit test | `UT-{scenario}-{seq}` | `UT-S01-01` |
| Scenario test | `ST-{scenario}-{seq}` | `ST-S01-01` |
| Acceptance criteria | `{scenario}-AC-{seq}` | `S01-AC-01` |

These IDs are a **binding contract** between design documents and runtime — they carry through from test-cases.md → test code → test-results.jsonl → acceptance-report.md.

## Unit Test Sources

### API Field Constraints
- `type` → Type error cases
- `format` (email, uuid) → Format validation cases
- `minLength` / `maxLength` → Boundary value cases
- `required` → Required field missing cases
- `enum` → Valid + invalid value cases

### DB Constraints
- `UNIQUE` → Duplicate insertion cases
- `NOT NULL` → Null value cases
- `CHECK` → Constraint violation cases
- `FOREIGN KEY` → Non-existent reference cases

### Business Rules
- Permission checks, state machine transitions, rate limiting, computation logic

## Scenario Test Sources

### Happy Path
The complete Step 1 → Step N sequence from the sequence diagram as an end-to-end call chain, verifying final state (DB records, return values).

### Exception Paths
Each EX exception case expanded into a scenario test: which Step triggers the exception, what happens after, whether other data integrity is preserved.

## Coverage Validation Checklist

- [ ] Each normal AC from Phase 1 → at least 1 ST case
- [ ] Each exception AC from Phase 1 → at least 1 ST or UT case
- [ ] Each EX case → at least 1 ST case
- [ ] Each `required` API field → at least 1 UT case
- [ ] Each `UNIQUE`/`CHECK` DB constraint → at least 1 UT case

This checklist is a self-check for the test designer. `openlogos verify` does not parse it, and it does not affect Gate 3.6.

## Tracing acceptance criteria to test cases

```markdown
| AC ID | Acceptance Criterion | Covered By |
|-------|----------------------|------------|
| S01-AC-01 | Normal: Fresh project init — create directory structure | ST-S01-01 |
| S01-AC-02 | Exception: Already initialized — display error | ST-S01-03, UT-S01-05 |
```

This table is a writing practice: it shows that every acceptance criterion has at least one test case. `openlogos verify` does not parse it. The Gate 3.6 verdict depends only on the test case IDs in the first column of the test tables and their results: the result ledger must be consistent, with zero failed and zero uncovered cases (see [`verify`](/cli/verify)).

## `[manual]` cases: needs a person

`[manual]` after the ID in the first cell marks a UT / ST / SMOKE case that **needs a person** (since 0.16.24); `[manual/<platform>]` marks one a person runs only on that platform. `openlogos verify` leaves UT/ST manual cases out of coverage and `openlogos smoke` leaves manual SMOKE out of the automated set; they are run by a person at smoke time in environments with manual acceptance enabled, and recorded with `openlogos accept` (see [Environments](/specs/environments)).

**The test, for every case**: keep the prepared machine, switch to a new version under test, remove the previous version's results and manual evidence — can the verify command produce valid evidence for the new version on its own?

- **Yes** → no person needed, no `[manual]`. Evidence the machine issues, collects or fetches itself (a container started in the test, a generated temporary certificate) is fine.
- **No** → `[manual]`. Typical cases: watching real TTY/PTY or UI rendering, clicking system dialogs or keychain prompts, plugging devices or external hardware, installing a signed build on a real device, logging into a real account, entering a verification code, providing fresh credentials or evidence each version.

Preparing the machine once (installing Docker, a JDK, a compiler, starting a local service) is **not** a person in the loop, provided that:

1. **The requirements are listed** as entries handed to [`change-writer`](/skills/change-writer) for the proposal's Acceptance Criteria, which a `[code]` task writes into `verify.requirements`: `env:<NAME>`, `command:<name>`, or `check:<name>` with a **read-only** check command (a cross-platform `node` script is recommended).
2. **Platform-limited cases skip only on their real condition**: when the platform, identity or capability does not apply, the reporter writes `reason_code: "platform-unavailable"` with a `detail` naming the condition. When the case does apply but a tool is missing, it must not skip — make the tool a `check:` entry so verify's pre-check reports `verify_env_not_ready`.

Helper test code for manual cases must stay out of the default verify entry (separate file names, groups or entries) — filtering results afterwards is not enough, because a started test may hang on input or a system dialog.

**Manual SMOKE** (since 0.16.25): write `| SMOKE-<module>-<seq> [manual] | … |` for checks a person must do every release; write no runner and no result rows for them (a result row fails the gate with `manual_smoke_result_id`), and describe what to do and what counts as a pass. Keep the first cell as "bare ID + marker". Cases that must be re-run on every release regardless of the change are chosen by people in the registry's `manual_acceptance.regression`; test-writer only **suggests** them in its hand-over.

## Post-deployment smoke cases

When the deployment plan says the module needs deployment, design `SMOKE-{module}-{seq}` cases from it (health checks, core entry points, migrations, static assets, configuration and secrets, a minimal critical path, logs). Each new or changed automated `SMOKE-*` case requires a smoke runner in the `[code]` tasks that writes its result to `smoke-results.jsonl`.

## Main-path cases

Main-path cases (since 0.16.27) are the cases whose failure means the product is unusable. With layered verification enabled, every proposal-level verify runs them, so they must be **few, fast and absolutely stable**. List them in a `## Main Path Cases` (or `## 主链路用例`) subsection of the test-case document — never as a marker in the table:

```markdown
- UT-S01-01 — the user can log in
- ST-S01-02
```

- Include a case only if all three hold: its failure means the core task cannot be done; it is fast; it is stable. **A case that ever failed intermittently does not belong** — a main-path case that passes only on rerun fails the verify (`main_path_flaky`).
- Never list `[manual]` or SMOKE cases, IDs not defined in this document, or duplicates; one subsection per document.
- The project-wide total is capped by `verify.layered.main_path_max` (default 50); going over fails the verify.
- The product owner and developers decide the main path. The Skill only proposes additions, removals or replacements in the proposal for the user to approve.
- `openlogos change-lint` warns `main_path_invalid` / `main_path_over_limit`; with layered verification on, verify fails on them before running any test.

## Outputs

| File | Location |
|------|----------|
| Test case documents | `logos/resources/test/` |
| Naming convention | `{scenario-number}-test-cases.md` |

## Best Practices

- **Test cases are design documents, not code** — actual test code is written during Step 4
- **Unit first, then scenario** — ensure building blocks are correct, then verify they fit together
- **Don't overlook DB constraints** — many bugs originate from database-level violations
- **Scenario tests focus on data passing between Steps** — this is where errors most commonly occur
- **Boundary values first** — prioritize boundary values over random values
- **Case IDs are cross-phase contracts** — any inconsistency causes `openlogos verify` to report incomplete results

## Related Skills

- Previous: [`api-designer`](/skills/api-designer) / [`db-designer`](/skills/db-designer) — design specs
- Next (API projects): [`test-orchestrator`](/skills/test-orchestrator) — design API orchestration tests
- Next (all projects): [`code-implementor`](/skills/code-implementor) — generate code with spec fidelity (Phase 3 Step 4)

## Trace tests to business rules

Read the scenario’s applicable business constraints and design positive and negative cases based on the referenced rules. Keep rule IDs in case descriptions or evidence so an update can be traced back to the affected cases.
