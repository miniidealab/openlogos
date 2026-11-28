---
name: code-implementor
description: "Generate business code and test code based on the full specification chain (sequence diagrams, API YAML, DB DDL, test case specs). Use when test cases exist in logos/resources/test/ but logos/resources/implementation/ is empty."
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

### Step 3: Generate Business Code

Implement business logic following the sequence diagram Step sequence, strictly adhering to API YAML and DB DDL fidelity rules.

### Step 4: Generate Test Code

Every test file must embed the OpenLogos reporter per `logos/spec/test-results.md`:

- Output path: `logos/resources/verify/test-results.jsonl`
- Format: JSONL (one JSON object per line)
- Each case outputs: `{ "id": "UT-S01-01", "status": "pass"|"fail"|"skip", ... }`

#### Test Entry That Selects Files From the Case List

Layered verification and slice checkpoints hand the cases to run to the test command through `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`. A test entry that ignores the list still yields a correct gate result, but it runs the full suite every time. Generate the entry in the same batch as the shared reporter:

1. Create the entry script from the templates in `logos/spec/test-results.md` ("按清单选文件的测试入口" / the test entry that selects files from the case list): a Node entry for vitest (for example `scripts/run-tests.mjs`), a Python entry for pytest (for example `scripts/run_tests.py`). Change only the constants at the top: the original test command, `INCLUDE`, `EXCLUDE` and the result file path.
   - vitest projects: add the two template files (the vitest config function and the vitest runner) and wire `vitest.config.ts` as the template shows — give the project's `include`, `exclude`, `includeSource`, `dir` and `typecheck` through the config function and register the runner. vitest's positional arguments are substring filters and `-t` matches the full name including suite names, so neither can be used to narrow.
   - pytest projects: add the collection-time filter from the template to the `conftest.py` that holds the reporter.
   - Use the current reporter templates: when started through the entry, the reporter only appends (the entry clears the result file once before each framework run), and the Python reporter takes the case ID from the test function's own name.
2. Point the verify test command in `logos/logos.config.json` (`pre_run_command`, or the configured `regression_command` / `incremental_command` / `verify.modules.<id>` command groups) at the entry, for example `"pre_run_command": "node scripts/run-tests.mjs"`.
3. Keep the rules of the template; do not rewrite it into another form:
   - The entry reads only the result of `openlogos select-tests --format json` and hands the files to the framework by exact path (vitest through the environment variable and the config function, pytest as positional arguments). Do not splice the text output into a command line with `$(openlogos select-tests …)`.
   - An empty array means "run zero cases this round": the entry handles it before calling the select command — it does not start the framework and truncates the result file to zero lines. Do not treat it as "no list", and do not let it depend on whether the command is available.
   - Cases outside the list in the selected files are filtered out before the run, judged by the leaf case's own ID (the template runner for vitest, deselection at collection time for pytest). Do not switch to vitest's `-t`.
   - **The reporter does not drop results by the list**: whatever an executed case reports is written. Filtering inside the reporter would hide unknown IDs and manual-case IDs from verify.
   - When the command is unavailable or does not narrow, run the original test command.
4. A case name (the function name for pytest) must start with its own case ID (`it('UT-S01-01: …')`, `def test_UT_S01_01_…`); otherwise the case is not started when narrowed. A suite name may carry an ID but does not replace the ID in the case name.
5. If the project already has its own implementation, keep it. The templates cover vitest and pytest only: for jest, Go and other stacks, and for vitest projects using workspace / `projects` or a custom runner, do not generate an entry and leave the test command as it is.

### Step 5: Self-Check

After each batch, verify:
- [ ] API route paths and HTTP methods match YAML
- [ ] HTTP status codes match YAML
- [ ] DB operations use correct table/column names from DDL
- [ ] All pre-declared UT/ST IDs exist in test code
- [ ] Reporter is embedded with correct output path
- [ ] The test entry that selects files from the case list is created (for stacks the templates cover) and the verify test command points at it; without a list, running the entry gives the same results as the original test command
- [ ] With `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` set to one case ID of this batch, only that case has a result; with it set to `[]`, the framework is not started and the result file has zero lines
- [ ] The reporter contains no code that filters results by the list
- [ ] vitest projects: `vitest.config.ts` gives `include` / `exclude` / `includeSource` / `dir` / `typecheck` through the config function and registers the runner; with two or more test files, every file's results are in the result file after running the entry

### Step 6: Guide Next Steps

After all batches complete, guide the user to run `openlogos verify` for Gate 3.5 acceptance.

## Output Specification

- **Business code**: `sourceRoots.src` (default `src/`)
- **Test code**: `sourceRoots.test` (default `test/`)
- **JSONL results**: `logos/resources/verify/test-results.jsonl`
- **Implementation manifest**: `logos/resources/implementation/implementation-manifest.md`

## Recommended Prompts

- `Help me implement S01`
- `Execute Phase 3 Step 4, batch by scenario`
- `Please execute Phase 3 Step 4 for S01. Deliver business code + test code + OpenLogos reporter in each batch.`
