---
name: code-implementor
description: "OpenLogos skill: code-implementor"
---

# Skill: Code Implementor

> Generate business code and test code based on the full specification chain (sequence diagrams, API YAML, DB DDL, test case specs). Ensure strict spec fidelity, embed OpenLogos reporter, and deliver closed-loop batches per scenario.

## Trigger Conditions

- User requests code implementation or code generation
- User mentions "Phase 3 Step 4", "code generation", "implement S01"
- Test case design is complete (`logos/resources/test/` is non-empty) and coding should begin
- User specifies a scenario number (e.g., S01) to implement

## Prerequisites

- `logos/resources/prd/3-technical-plan/2-scenario-implementation/` contains sequence diagrams (**required**)
- `logos/resources/api/` contains API specifications (read if present)
- `logos/resources/database/` contains DB DDL (read if present)
- `logos/resources/test/` contains test case specifications (**required**)
- `logos/logos-project.yaml` contains `tech_stack` (**required**)

If sequence diagrams or test case directories are empty, prompt the user to complete Phase 3 Step 1 (scenario-architect) and Step 3a (test-writer) first.

## Core Capabilities

1. Load full specification context to establish an implementation baseline
2. Plan batch execution strategy, splitting large tasks by scenario or module
3. Generate business code strictly consistent with API YAML (routes, status codes, error codes, fields)
4. Generate data access code strictly aligned with DB DDL (table names, column names, types, constraints)
5. Generate test code with IDs exactly matching test-cases.md
6. Embed OpenLogos reporter in test code (outputting to `test-results.jsonl`)
7. Self-check after each batch to ensure spec fidelity

## Relationship with test-writer and code-reviewer

This Skill sits in the middle of a three-Skill chain:

- **test-writer** (Step 3a): Designs test case **specification documents** (Markdown), defines UT/ST IDs — the "exam designer"
- **code-implementor** (Step 4, this Skill): Transforms all specs into **runnable business code and test code** — the "exam taker"
- **code-reviewer** (after Step 4): Audits generated business code against specs, outputs a review report — the "exam grader"

test-writer writes no code; code-implementor designs no test cases; code-reviewer modifies no code. Together they form a **Design → Execute → Review** closed loop.

## Execution Steps

### Step 1: Load Specification Context

**Before writing any line of code**, read the following documents to establish full context:

| Document | Path | Purpose |
|----------|------|---------|
| Architecture | `prd/3-technical-plan/1-architecture/` | Overall structure, framework, design patterns |
| Sequence diagrams | `prd/3-technical-plan/2-scenario-implementation/` | Implementation blueprint — Step sequence = code call chain |
| API specs | `logos/resources/api/*.yaml` | Endpoint contracts — routes, methods, status codes, fields |
| DB DDL | `logos/resources/database/*.sql` | Data layer contracts — table structures, constraints, indexes |
| Test case specs | `logos/resources/test/*-test-cases.md` | Verification targets — UT/ST IDs, expected inputs/outputs |
| Orchestration tests | `logos/resources/scenario/*.json` | End-to-end verification targets (API projects) |
| Project config | `logos/logos-project.yaml` | `tech_stack`, `external_dependencies` |
| Source roots | `logos/logos.config.json` → `sourceRoots` | Output root directories for business code and test code |

After loading, confirm:
- Which scenarios are in scope (S01, S02...)
- Which API endpoints and DB tables are involved
- Total UT/ST case count
- Technology stack confirmation (language, framework, test framework)
- Source output directories confirmed (read `sourceRoots.src` and `sourceRoots.test`; default to `src/` and `test/` if absent)

### Step 2: Plan Batch Strategy

**Large tasks must be batched, but each batch must be closed-loop.**

1. **Split dimension**: By scenario (S01, S02) or by module (auth, projects)
2. **Pre-batch declaration**: Before each batch, list the UT/ST case IDs covered, ensuring traceability to `logos/resources/test/*.md`
3. **Closed-loop requirement**: Each batch must deliver all three elements — business code + test code + reporter
4. **No deferred testing**: "Write all business code first, add tests later" is not allowed

Output format example:

```markdown
## Batch Scope

- Scenario: S01 (User Registration)
- Endpoints: POST /api/auth/register, POST /api/auth/verify-email
- DB tables: users, profiles
- Covered cases: UT-S01-01 ~ UT-S01-08, ST-S01-01 ~ ST-S01-03
```

### Step 3: Generate Business Code

Implement business logic following the sequence diagram Step sequence, **strictly adhering to these spec fidelity rules**:

#### API Fidelity (mandatory)

| Rule | Description |
|------|-------------|
| Route paths | Code routes must exactly match API YAML `paths` |
| HTTP methods | GET/POST/PUT/DELETE must match |
| Request body fields | Code must read all `required` fields from YAML `requestBody.schema` |
| Field validation | `type`, `format` (email/uuid), `minLength` constraints must be validated in code |
| Response fields | Returned JSON field names and types must match YAML `responses.schema` |
| HTTP status codes | Normal and error status codes must match YAML definitions (don't return 200 when spec says 201) |
| Error response format | Must follow the unified `{ code, message, details? }` format |

#### DB Fidelity (mandatory)

| Rule | Description |
|------|-------------|
| Table and column names | Names referenced in code must match DDL exactly (no typos, no case mismatches) |
| Field types | Value types in code must match DDL definitions (e.g., cents not dollars for INTEGER amounts) |
| Constraint compliance | NOT NULL fields must always have values; UNIQUE fields must handle conflicts; CHECK enum values need corresponding constants |
| Transaction usage | Multi-table write operations must be wrapped in transactions |
| Parameterized queries | String-concatenated SQL is prohibited; use parameterized queries |

#### Exception Handling (mandatory)

- Every EX exception case in sequence diagrams must have a corresponding error handling branch in code
- External service calls (DB, third-party APIs) must have timeout and error handling
- Empty catch blocks (silently swallowed exceptions) are not allowed
- Multi-step write failures need compensation/rollback mechanisms

### Step 4: Generate Test Code

#### Test ID Contract

Test case IDs in code must **exactly match** those defined in `test-cases.md`:

- `UT-S01-01` must be used verbatim in test code — no renaming, abbreviating, or reordering
- These IDs are a cross-phase contract: test-cases.md → test code → test-results.jsonl → acceptance-report.md

#### OpenLogos Reporter Embedding

Every test file must embed the OpenLogos reporter, implemented per the template in `logos/spec/test-results.md`:

- Output path: `logos/resources/verify/test-results.jsonl`
- Format: JSONL (one JSON object per line)
- Each case outputs: `{ "id": "UT-S01-01", "status": "pass"|"fail"|"skip", ... }`
- First run truncates the file, subsequent writes append
- Ensure `logos/resources/verify/` directory exists before writing

Select the reporter template for the appropriate language (TypeScript/Python/Go, etc.) based on `tech_stack` (templates in `logos/spec/test-results.md`).

Java (JUnit) projects do not call a reporter inside test methods: add the "Java 结果监听器" (JUnit Platform result listener) from `logos/spec/test-results.md` ("按清单选文件的测试入口：jest 与 JUnit") and register it through ServiceLoader; it reports every test method automatically. Start each test method's own name with its case ID in underscore form (`void UT_S01_01_detectProjectName()`).

#### Test Entry That Selects Files From the Case List

Layered verification and slice checkpoints hand the cases to run to the test command through `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`. A test entry that ignores the list still yields a correct gate result, but it runs the full suite every time. Generate the entry in the same batch as the shared reporter:

1. Create the entry script from the templates in `logos/spec/test-results.md` ("按清单选文件的测试入口" and "按清单选文件的测试入口：jest 与 JUnit"): the matching Node entry for vitest, jest, Maven or Gradle (for example `scripts/run-tests.mjs`), a Python entry for pytest (for example `scripts/run_tests.py`). Change only the constants at the top: the original test command, `INCLUDE`, `EXCLUDE` and the result file path.
   - vitest projects: add the two template files (the vitest config function and the vitest runner) and wire `vitest.config.ts` as the template shows — give the project's `include`, `exclude`, `includeSource`, `dir` and `typecheck` through the config function and register the runner. vitest's positional arguments are substring filters and `-t` matches the full name including suite names, so neither can be used to narrow.
   - pytest projects: add the collection-time filter from the template to the `conftest.py` that holds the reporter.
   - jest projects: add the template's jest test environment file and point the jest config's `testEnvironment` at it (put the project's previous test environment into the template's `BASE_ENVIRONMENT`); handle every `@jest-environment` docblock in test files — delete the ones equal to `BASE_ENVIRONMENT`, and for files that need another environment copy the template with that `BASE_ENVIRONMENT` and point the docblock at the copy; otherwise those files are not filtered when narrowed. The original test command carries no test paths and no `-t`. Use the TypeScript reporter template.
   - Maven / Gradle Java projects: add the three classes (result listener, post-discovery filter, JSON list parser) and the two ServiceLoader registration files; complete the test dependencies as "JUnit 的接法" says — `junit-platform-launcher` visible at test compile time (Maven `test` scope, Gradle `testImplementation`), `junit-vintage-engine` for JUnit 4 projects, and `useJUnitPlatform()` on the Gradle test task. The entry's original command carries no `-Dtest` / `--tests`; for Gradle it must include `--rerun`.
   - Use the current reporter templates: when started through the entry, the reporter only appends (the entry clears the result file once before each framework run), and the Python reporter takes the case ID from the test function's own name.
2. Point the verify test command in `logos/logos.config.json` (`pre_run_command`, or the configured `regression_command` / `incremental_command` / `verify.modules.<id>` command groups) at the entry, for example `"pre_run_command": "node scripts/run-tests.mjs"`.
3. Keep the rules of the template; do not rewrite it into another form:
   - The entry reads only the result of `openlogos select-tests --format json` and hands the files to the framework by exact path (vitest through the environment variable and the config function, pytest as positional arguments, jest through `--runTestsByPath` with real paths). The Java entry passes no files or classes to the build tool; it only enables the filter through the environment. Do not splice the text output into a command line with `$(openlogos select-tests …)`.
   - An empty array means "run zero cases this round": the entry handles it before calling the select command — it does not start the framework and truncates the result file to zero lines. Do not treat it as "no list", and do not let it depend on whether the command is available.
   - Cases outside the list in the selected files are filtered out before the run, judged by the leaf case's own ID (the template runner for vitest, deselection at collection time for pytest, the template test environment for jest, the post-discovery filter for Java). Do not switch to vitest's or jest's `-t`.
   - **The reporter does not drop results by the list**: whatever an executed case reports is written. Filtering inside the reporter would hide unknown IDs and manual-case IDs from verify.
   - When the command is unavailable or does not narrow, run the original test command.
4. A case name (the function name for pytest, the test method name for Java) must start with its own case ID (`it('UT-S01-01: …')`, `def test_UT_S01_01_…`, `void UT_S01_01_…()`); otherwise the case is not started when narrowed. A suite or class name may carry an ID but does not replace the ID in the case name.
5. If the project already has its own implementation, keep it. The templates cover vitest, pytest, jest and JUnit (Maven / Gradle; JUnit 4 through the Vintage engine): for Go, TestNG, Kotlin and other stacks, for vitest workspace / `projects`, jest `projects` or custom-runner setups, and for native JUnit 4 projects that do not run on the JUnit Platform, do not generate an entry and leave the test command as it is.

#### Test Code Structure

- Unit tests: Each UT case maps to an independent test function
- Scenario tests: Each ST case maps to an end-to-end flow test
- Test data: Each test prepares isolated test data and cleans up afterward, ensuring idempotency

### Step 5: Self-Check

After each batch, run through this checklist (a lightweight pre-check before code-reviewer):

- [ ] API route paths and HTTP methods match YAML
- [ ] HTTP status codes (normal + error) match YAML
- [ ] Error response format follows `{ code, message }` convention
- [ ] DB operations use correct table and column names from DDL
- [ ] Multi-table writes use transactions
- [ ] All pre-declared UT/ST IDs exist in test code
- [ ] Reporter is embedded with correct output path
- [ ] The test entry that selects files from the case list is created (for stacks the templates cover) and the verify test command points at it; without a list, running the entry gives the same results as the original test command
- [ ] With `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` set to one case ID of this batch, only that case has a result; with it set to `[]`, the framework is not started and the result file has zero lines
- [ ] The reporter contains no code that filters results by the list
- [ ] vitest projects: `vitest.config.ts` gives `include` / `exclude` / `includeSource` / `dir` / `typecheck` through the config function and registers the runner; with two or more test files, every file's results are in the result file after running the entry
- [ ] No hardcoded sensitive data (passwords, keys, test fixtures)

If any inconsistency is found, **fix it immediately before delivery** — don't wait for the code-reviewer phase.

### Step 6: Guide Next Steps

After each batch:

1. **Prompt to run tests**: Tell the user the test command (e.g., `npm test`, `pytest`)
2. **Prompt to check results**: Confirm `logos/resources/verify/test-results.jsonl` was generated
3. **After all batches complete**: Guide the user to run `openlogos verify` for Gate 3.5 acceptance
4. **Update sourceRoots**: If the actual source directories differ from `sourceRoots` in `logos.config.json`, update the config to reflect the real paths. For example, if business code is placed in `app/` instead of the default `src/`, update `sourceRoots.src` to `["app"]`
5. **Write implementation manifest**: Create an implementation manifest file in `logos/resources/implementation/` (e.g., `implementation-manifest.md`) recording the scenarios, endpoints, and case IDs covered, marking Phase 3-4 as complete

If the user wants a quality audit, suggest using the `code-reviewer` Skill.

## Output Specification

- **Business code**: Output to the directories specified by `sourceRoots.src` (default `src/`, as configured in `logos.config.json`)
- **Test code**: Output to the directories specified by `sourceRoots.test` (default `test/`, as configured in `logos.config.json`)
- **Reporter**: Embedded in test code (not a standalone file)
- **JSONL results**: `logos/resources/verify/test-results.jsonl`
- **Implementation manifest**: `logos/resources/implementation/implementation-manifest.md` (created after all batches complete)

## Best Practices

- **Spec fidelity is the #1 priority**: Code must strictly match API YAML / DB DDL — most production bugs come from subtle inconsistencies between code and specs
- **Writing business code before test code within a batch is fine**, but both must be completed in the same batch — never split across batches
- **Don't forget the reporter**: This is the key to `openlogos verify` automated acceptance — no reporter means no automated verification
- **Don't invent test IDs**: IDs in test code must come from test-cases.md — never add new ones or rename existing ones
- **Don't skip exception handling**: Every EX case in the sequence diagram must have a corresponding code branch
- **Self-check is cheaper than rework**: A 5-minute Step 5 self-check can prevent 30 minutes of rework during code-reviewer
- **Batch granularity**: One scenario per batch is a good default; one API endpoint per batch is too granular

## Recommended Prompts

The following prompts can be copied directly for AI use:

- `Help me implement S01`
- `Generate business code and test code for S01 based on the specs`
- `Execute Phase 3 Step 4, batch by scenario`
- `Implement S01, ensuring consistency with API YAML and DB DDL`
- `Please execute Phase 3 Step 4 for S01. Deliver business code + test code + OpenLogos reporter in each batch.`

## Step 2 Supplement: Slice Loop and Verify Scope

> Synchronized with the Chinese `SKILL.md` section「Step 2 补充：切片循环驱动模型（change-flow-redesign）」(slice-verify-efficient-mode). Since change-flow-redesign, launched `implement` advances as a **slice loop** (scenario S31): each unchecked line in the `[code]` section of `tasks.md` is one slice, driven slice by slice by the host (e.g. the RunLogos driver).

> 🚦 **Activation precondition (highest priority)**: the "one slice per round" discipline below applies **only when `openlogos next` actually returns `next_node.slice`** (i.e. the host / driver is injecting "do only this slice" context). If you are **not** being injected slice by slice — manual execution, no driver loop, or a CLI that does not support the slice loop (< 0.11) — you **must implement every unchecked slice of the `[code]` section in this run** (each slice still closed-loop: business code + its UT/ST + reporter), then hand over to `verify`. Never treat a single `[code]` line as "the first slice" and stop: the final verify always runs a full regression, so the remaining slices' missing tests would keep it red and the loop would deadlock in `verify-failed`.

Slice-loop discipline (only when the precondition above holds):

1. **One slice per round**: the host injects `next_node.slice` / `slice_state.current` context ("only this slice + its specs/tests").
2. **Each slice is closed-loop**: business code + the slice's UT/ST tests + OpenLogos reporter are delivered together; test IDs come from the `UT-Sxx-..` / `ST-Sxx-..` annotated on the `[code]` line.
3. **Checkpoint scope follows the frozen `verify_scope`; final is always a full regression**: read the scope from `slice_verification_state.verify_scope` in `openlogos status` / `next --format json`.
   - `baseline` (also for manifests planned before this field existed): each slice checkpoint re-runs the baseline cases + confirmed slices + this slice.
   - `null`: the manifest is not ready or invalid; follow the recovery guidance from `next` and do not assume a scope.
   - `owned` (projects whose defined case count reached `verify.slice_scope_threshold`): each slice checkpoint verifies only the owned cases of the confirmed slices and this slice (`eligible_test_ids`); baseline regression is carried by the final verify after all slices are done.
   - In both scopes the owned cases of earlier slices are re-verified at every checkpoint, so a later slice breaking an earlier one still turns red; the final verify runs every defined case once with 100% coverage, ruling out "locally green, globally red".
4. **Scope your pre-delivery self-test, check the slice only when green**: under `owned`, run only the tests covering this slice's `eligible_test_ids` before delivery and **do not run the full regression yourself** — the final verify does that, and running it again per slice doubles the cost; under `baseline`, keep including the baseline regression. Once the checkpoint's tests pass, the host checks the slice's `[code]` line — OpenLogos only derives, never checks boxes.
5. **Convergence = all slices checked ∧ final full test green** (`code_slices_green`); reaching `max_iters` (default 30) escalates to `gate:implement:loop-exhausted` (`skippable:false`).
6. **Which slice to fix is decided by the verify failure output**: `next_node.slice` points at the next **unbuilt** slice, not the slice to repair; when a checkpoint or the final verify turns red, the repair target is judged from the failure details by the host / implementer.

> Non-launched projects (initial single-module / initial multi-module) do not activate the slice loop by default and keep the existing "batch by scenario / sub-module" strategy.

### Step 2 Supplement 2: Pre-Delivery Self-Test When Layered Verification Is On (layered-lite-tier)

> Synchronized with the Chinese `SKILL.md` section「Step 2 补充二：分层验收开启时的交付前自测（layered-lite-tier）」. Applies when the project has layered verification on (`verify.layered.enabled` is `true` in `logos/logos.config.json`), for either tier (full or lite) and with or without a slice manifest. When it is off, this section does not apply and the rules above stand.

Proposal-level verification runs only the cases in "this verification set". If the pre-delivery self-test still runs the full suite, the time and tokens saved by verify are spent again by the self-test. With layered verification on, the self-test and verify use the same list.

**How to get the list**

1. In the project root run `openlogos layered status --format json` and read `data.plan`. The command is read-only and not restricted by the guard: it runs no tests, writes no verification history and forms no slice checkpoint.
2. `plan.eligible_test_ids` is exactly what `openlogos verify` would run right now, and it is the scope of this self-test.
3. **Do not run `openlogos verify` to obtain the list.** That is the formal verification: it writes verification history, and for sliced proposals it forms a checkpoint; it is a human confirmation point started by the user or the host.

**How to self-test**

- Run only the **cases** in `plan.eligible_test_ids`; do not run the full regression yourself. The scope is per case, not per test file: one test file can hold both cases on the list and cases off the list (for example this slice's case and a later slice's case in the same file), and running the whole file runs the off-list cases too.
  - **Prefer the adapted test entry, but first confirm it will narrow this round.** After selecting files the entry also filters out the off-list cases inside them (`logos/spec/test-results.md`, "按清单选文件的测试入口"), but **when it cannot select files it falls back to the original test command** — every test file and every case starts, and the in-file filter is off. That fallback is acceptable for the formal `openlogos verify` (the gate is still correct); it is not acceptable for the pre-delivery self-test, because cases of later slices would run. So before running the entry, do one read-only check:
    1. Put the list as a JSON array in the environment variable `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` and run `openlogos select-tests --format json` with the same `--include` / `--exclude` set that the entry script configures at its top (read-only, starts no tests).
    2. `data.narrowed` is `true` and `data.files` is non-empty: the entry will take the narrowing branch this round; run the test entry with the same environment variable.
    3. `data.narrowed` is `false` (see `data.reason`, e.g. `ids_not_found` — a case ID assembled at runtime with no complete literal in the source; `data.missing_ids` names the cases), or the command is unavailable, or `data.files` is empty: **do not run the test entry.** Use the single-case selector described next; when the framework has no reliable one, stop this self-test and report the concrete reason to the user (reason code, missing IDs) with the fix (write the complete ID in the test file that registers the case, then retry). Do not substitute a whole-file or full run.
    4. When so many files are selected that the entry would fall back because the total path length exceeds its limit, handle it like step 3.
  - **Without an adapted entry, running by hand**: use a selector that pins a single case in the test framework and name the listed cases one by one — for example a full pytest node ID (`tests/test_x.py::test_ut_s01_04`). Do not pass only a file path.
  - **When the framework has no reliable single-case selector** (e.g. vitest: positional arguments are substring filters and `-t` matches the full name including suite names, neither narrows reliably): run a whole file only when every case in it is on the list; otherwise adapt the test entry from the templates first.
  - After the self-test, check which cases actually ran, as a second line of defense: an off-list case that ran (especially one in `plan.pending_test_ids`) means the selection was wrong; its failure says nothing about this slice, and you must not implement later slices early to make it pass. The after-the-fact check does not replace the check before running — once a case has started, this self-test is already out of scope.
- **The list always wins.** `plan.expansion.level` is informational and does not override the list:
  - for a proposal without slices that expanded to full, the list itself is every case; run the list;
  - for a sliced proposal, even when the expansion level is `full` (e.g. the proposal declares `shared_change: true`), the list still holds only the cases the current slice can run. `plan.pending_test_ids` are the not-yet-implemented cases of later slices — **do not run them**, they are bound to fail now. The full regression is carried by the final verify after all slices are done.
- Fix failing cases on the list before delivery; cases off the list are outside this self-test and are not run "just in case".

**When the list is unavailable or says verify would fail**

| State of `plan` | What to do |
|---|---|
| `null` | Layered verification is off or there is no active proposal: this section does not apply; self-test by the existing rules |
| `available` is `false` | Handle `reason` (e.g. an invalid slice manifest: follow the recovery guidance from `openlogos next`); do not fall back to a full self-test |
| `gate_block` is `layered_set_empty` | No case would verify this change and verify will FAIL outright: add or modify test cases for the change (through a spec delta), or declare the affected scenarios in the proposal's "Affected Scenarios" section |
| `gate_block` is `main_path_invalid` / `main_path_over_limit` | The main-path section is malformed or over its limit and verify will FAIL before running anything: report it to the user, who decides how to fix the section |
| `gate_block` is `test_change_set_invalid` | The merged proposal's test change set is invalid: follow verify's existing recovery guidance |

**Do not**

- Do not run the full suite before delivery "to be safe". Full regression is done before release with `openlogos verify --release`; `openlogos status` shows how many proposals on the current code line are not yet covered by a release-level pass.
- Do not run `openlogos layered enable` / `disable` yourself to change the tier; the switch is the user's decision.
- Do not treat `plan` as verification evidence: a green self-test is not a passed verification; the formal `openlogos verify` is still required.

## After merge, change specs only through deltas (merged-target-protection)

After the proposal is merged (the proposal directory has `SPEC_MERGED`) and before it is archived, the merged targets listed in `SPEC_MERGED`'s `merge_baseline.targets[].path` — including root `spec/` and `skills/`, not only `logos/resources/` — may only be changed through the matching delta under this proposal's `deltas/`, written by the incremental merge (`openlogos merge <slug>`).

- Do not edit those main documents directly, and do not "edit both the delta and the main document". The guard rejects such writes; writes through Bash are reported by the post-check.
- When a self-test needs the new content, change the delta and test after the incremental merge writes it; do not edit the main document temporarily for testing.
- If they were already edited directly: edits identical to the new delta's merge result are adopted by a plain merge; for the rest, run `openlogos merge <slug> --restore-drift` to save the edits as a patch under `reviews/drift/` and rewrite from the delta; the review decides what to do with the patch.
