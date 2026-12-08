---
title: Test Results Format
description: The JSONL format specification for cross-framework test result reporting used by openlogos verify.
---

OpenLogos defines a standard JSONL (JSON Lines) format for test results that works across any programming language and test framework. AI embeds a small reporter in generated test code; `openlogos verify` reads the output to perform automated acceptance.

## Design Rationale

OpenLogos does not bind to any test framework. Instead, **AI embeds a lightweight reporter (~20 lines) into generated test code** that writes each case result to a unified format file. `openlogos verify` only needs to parse this one format.

Key advantages:

| Property | Benefit |
|----------|---------|
| Zero framework dependency | vitest, jest, pytest, go test, cargo test all produce the same format |
| Zero adaptation cost | `openlogos verify` parses exactly one format |
| AI-native | Reporter code is under 20 lines — AI writes it alongside test code |
| Native case IDs | No regex extraction from test names — ID is a first-class data field |

## File Path

Default path:

```
logos/resources/verify/test-results.jsonl
```

Customizable via `logos.config.json` → `verify.result_path`.

## Format: JSONL

The file uses **JSONL** (JSON Lines) — one independent JSON object per line, separated by newlines.

Why JSONL over a JSON array:

| Property | JSONL | JSON Array |
|----------|-------|------------|
| Append writes | Direct append one line | Must maintain closing bracket |
| Streaming reads | Parse line by line | Must read entire file |
| Partial corruption | One broken line doesn't affect others | Mismatched brackets break the whole file |
| Cross-language writes | `JSON.stringify(obj) + "\n"` | Must manually manage commas and brackets |

## Field Definitions

Each line is a JSON object with the following fields:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Yes | Case ID, exactly matching `UT-xx` / `ST-xx` from `test-cases.md` |
| `status` | `"pass"` \| `"fail"` \| `"skip"` | Yes | Execution result |
| `duration_ms` | number | No | Execution time in milliseconds |
| `timestamp` | string (ISO 8601) | No | Execution time, e.g., `2026-04-03T15:30:01Z` |
| `error` | string | Required when `status=fail` | Failure reason (assertion error message) |
| `scenario` | string | No | Scenario ID (e.g., `S01`), for ID prefix consistency validation |
| `reason_code` | string | No | Machine-readable skip reason. A platform skip is always `"platform-unavailable"` (see [Skip classification](#skip-classification-and-platform-skips)) |
| `detail` | string | No | Skip explanation. Required and non-empty for a platform skip: the platform or condition the case needs, e.g. `requires win32` |

### Example

```jsonl
{"id":"UT-S01-01","status":"pass","duration_ms":12,"timestamp":"2026-04-03T15:30:01Z"}
{"id":"UT-S01-02","status":"fail","duration_ms":45,"timestamp":"2026-04-03T15:30:01Z","error":"Expected exit code 0, got 1"}
{"id":"UT-S01-03","status":"skip","timestamp":"2026-04-03T15:30:01Z"}
{"id":"ST-S01-01","status":"pass","duration_ms":230,"timestamp":"2026-04-03T15:30:02Z","scenario":"S01"}
{"id":"ST-S01-30","status":"skip","timestamp":"2026-04-03T15:30:02Z","reason_code":"platform-unavailable","detail":"requires win32"}
```

### Field Constraints

- `id` must match regex `^(UT|ST)-S\d{2}-\d{2,3}$`
- `status` allows only three values: `pass`, `fail`, `skip`
- `error` is required when `status=fail`, optional otherwise
- `reason_code` / `detail` are optional; old records without them stay valid. They do not change what `status` means — they only feed the skip classification
- If the same `id` appears multiple times (e.g., retries), `openlogos verify` uses the **last occurrence**

## Runtime Conventions

### Truncation Strategy

Before each full test run, the reporter should **truncate** the results file to ensure it only contains the latest run's results. Recommended approaches:

- Truncate in the test suite's `globalSetup` or equivalent hook
- Or truncate during the reporter's initialization phase
- When the tests are started by a [test entry that selects files from the list](#test-entry-that-selects-files-from-the-list), the entry truncates the file once before each framework run and sets `OPENLOGOS_TEST_RESULTS_RESET=1`; the reporter then only appends. Otherwise, with frameworks that isolate each test file (vitest and jest by default), every file gets its own reporter instance and a later file would wipe the earlier files' results

### Directory Creation

The reporter must ensure `logos/resources/verify/` exists before writing (`mkdir -p` equivalent).

### Batch Execution Convention (Large Tasks)

When Phase 3 Step 4 uses "batch generation", the reporter still outputs results on a per-run basis, following these constraints:

1. **Case ID alignment** — Before each batch, declare the `UT-xx` / `ST-xx` IDs covered; IDs written in test code must exactly match `logos/resources/test/*.md`
2. **Consistent truncation** — Whether batched or not, truncate the results file before running the batch's full test suite to avoid stale data
3. **Duplicate ID handling** — If the same `id` appears multiple times in one run (retries), `openlogos verify` uses the last record
4. **Per-batch verification** — Run tests and validate JSONL after each batch to catch "business code only, no tests" or ID mismatches early

## Reporter Code Templates

The following are reference implementations for each language. AI selects the appropriate template based on the project's `tech_stack` during Phase 3 Step 4 ([`code-implementor`](/skills/code-implementor) Skill) and embeds it into test code.

### Recommended: Shared Reporter File Pattern

**Do not inline reporter code in every test file.** Multi-file projects should create one shared utility file and import from it everywhere:

```
<test-root>/
└── helpers/
    └── reporter.ts    ← all test files import from here
```

Benefits:
- Path configuration is in one place — no risk of wrong relative paths in nested test files
- New test files only need to `import` — reporter is never accidentally omitted
- Truncation logic is maintained in one place

### TypeScript (vitest / jest)

````typescript
import { appendFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const RESULT_PATH = 'logos/resources/verify/test-results.jsonl';
let initialized = false;

function reportResult(
  id: string,
  status: 'pass' | 'fail' | 'skip',
  error?: string,
  durationMs?: number,
) {
  if (!initialized) {
    mkdirSync(dirname(RESULT_PATH), { recursive: true });
    // Started by the test entry: the entry already truncated the file once, so only append
    if (process.env.OPENLOGOS_TEST_RESULTS_RESET !== '1') writeFileSync(RESULT_PATH, '');
    initialized = true;
  }
  const record: Record<string, unknown> = {
    id,
    status,
    timestamp: new Date().toISOString(),
  };
  if (durationMs !== undefined) record.duration_ms = durationMs;
  if (error) record.error = error;
  appendFileSync(RESULT_PATH, JSON.stringify(record) + '\n');
}
````

Usage in test cases:

````typescript
import { describe, it, expect } from 'vitest';

describe('S01: CLI Init', () => {
  it('UT-S01-01: should detect project name from package.json', () => {
    const start = Date.now();
    try {
      const result = detectProjectName('/path/to/project');
      expect(result.name).toBe('my-project');
      reportResult('UT-S01-01', 'pass', undefined, Date.now() - start);
    } catch (e) {
      reportResult('UT-S01-01', 'fail', String(e), Date.now() - start);
      throw e;
    }
  });
});
````

### Python (pytest)

````python
# conftest.py
import json
import os
import time
import re
import pytest

RESULT_PATH = "logos/resources/verify/test-results.jsonl"
_initialized = False


def _ensure_file():
    global _initialized
    if not _initialized:
        os.makedirs(os.path.dirname(RESULT_PATH), exist_ok=True)
        if os.environ.get("OPENLOGOS_TEST_RESULTS_RESET") != "1":
            open(RESULT_PATH, "w").close()
        _initialized = True


def _extract_test_id(name: str) -> str | None:
    """Extract UT-S01-01 or ST-S01-01 from test function name."""
    match = re.search(r"(UT|ST)_S\d{2}_\d{2,3}", name)
    if match:
        return match.group().replace("_", "-")
    return None


def _item_test_id(item) -> str | None:
    """Only the test function's own name: not the file path, class name or parametrize suffix."""
    return _extract_test_id(getattr(item, "originalname", None) or item.name)


@pytest.hookimpl(tryfirst=True, hookwrapper=True)
def pytest_runtest_makereport(item, call):
    outcome = yield
    report = outcome.get_result()
    if report.when == "call":
        _ensure_file()
        test_id = _item_test_id(item)
        if not test_id:
            return
        record = {
            "id": test_id,
            "status": "pass" if report.passed else "fail",
            "duration_ms": round(report.duration * 1000),
            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        }
        if report.failed:
            record["error"] = str(report.longrepr)[:500]
        with open(RESULT_PATH, "a") as f:
            f.write(json.dumps(record) + "\n")
````

Python test function naming convention — use underscores instead of hyphens:

````python
def test_UT_S01_01_detect_project_name():
    result = detect_project_name("/path/to/project")
    assert result["name"] == "my-project"
````

The ID comes only from the test function's own name; IDs in file, directory or class names are ignored (`tests/test_UT_S01_01.py::test_UT_S01_02_other` reports `UT-S01-02`).

### Go

````go
package testutil

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"
)

const ResultPath = "logos/resources/verify/test-results.jsonl"

var (
	once sync.Once
	mu   sync.Mutex
)

type TestResult struct {
	ID         string `json:"id"`
	Status     string `json:"status"`
	DurationMs int64  `json:"duration_ms,omitempty"`
	Timestamp  string `json:"timestamp"`
	Error      string `json:"error,omitempty"`
}

func ReportResult(id, status string, durationMs int64, err string) {
	once.Do(func() {
		os.MkdirAll(filepath.Dir(ResultPath), 0o755)
		os.WriteFile(ResultPath, nil, 0o644)
	})
	r := TestResult{
		ID:         id,
		Status:     status,
		DurationMs: durationMs,
		Timestamp:  time.Now().UTC().Format(time.RFC3339),
		Error:      err,
	}
	b, _ := json.Marshal(r)
	mu.Lock()
	defer mu.Unlock()
	f, _ := os.OpenFile(ResultPath, os.O_APPEND|os.O_WRONLY|os.O_CREATE, 0o644)
	defer f.Close()
	fmt.Fprintf(f, "%s\n", b)
}
````

## Related Specifications

| Specification | Relationship |
|---------------|-------------|
| [`test-writer`](/skills/test-writer) Skill | Defines case IDs (`UT-xx` / `ST-xx`) — the source for the `id` field in JSONL |
| [`code-implementor`](/skills/code-implementor) Skill | Drives reporter embedding during Step 4 code generation |
| [`test-orchestrator`](/skills/test-orchestrator) Skill | API orchestration tests can also produce JSONL in this format |
| [Project Structure](/specs/project-structure) | Defines the `logos/resources/verify/` directory location |
| `logos.config.json` | `verify.result_path` can override the default path |
| [`openlogos verify`](/cli/verify) | Reads this format and generates the acceptance report |

## Run history and concurrent runs

`logos/resources/verify/history/<run_id>.json` is the per-run structured index. With an active proposal, `verify-runs/<run_id>/` holds results and a snapshot of the final report; archive moves the directory with the proposal. A `verify.history.raw_in_proposal: false` setting keeps raw text and the report snapshot in `logos/.openlogos-runtime/verify-runs/`. Latest result files remain separate. Verification and smoke acquire result-path locks before touching those files.

## `[manual]` cases

A `[manual]` marker after the ID in the first cell of a case table marks a case that **needs a person** (UT, ST or SMOKE):

```markdown
| ST-S01-05 [manual] | A person watches colors and the cursor in a real terminal | ... |
| UT-S01-77 [manual/windows] | A person confirms a system dialog on Windows | ... |
| SMOKE-core-12 [manual] | A person installs the signed package on a real device | ... |
```

- **The test**: keep the prepared machine, switch to a new version under test and remove the previous version's results and human evidence. If the verify command can then produce evidence for the new version on its own, the case is automatic. Otherwise it must be marked `[manual]`. The rule is the same for UT, ST and SMOKE.
- One-time machine preparation (installing Docker, a JDK, a compiler) is not human involvement, but it must be declared in [`verify.requirements`](#environment-requirements-verifyrequirements). Evidence a person has to prepare again for every version (screenshots, per-version credentials) is.
- `[manual/<platform>]` means "needs a person, on that platform".
- Manual cases write no JSONL rows: a row for one fails the gate (`manual_test_result_id`, or `manual_smoke_result_id` for SMOKE). They are not counted in `defined_count` or `uncovered_cases`, are counted separately as `manual_count`, and an acceptance criterion covered only by manual cases is shown as manual-pending instead of failing.
- **Test entries must not start manual cases.** verify only leaves them out of the counts; the configured test commands must exclude manual test code before scheduling (for example a vitest `exclude` for `*.manual.test.ts`, or pytest `-m "not manual"`). The same applies to smoke runners.
- Manual cases are run by a person after deployment, during the smoke stage, and recorded with [`openlogos accept`](/cli/accept) when the environment enables `manual_acceptance` (see [Environments](/specs/environments)). Their results go into the local deployment ledger, never into `smoke-results.jsonl`. A project whose only smoke cases are manual gets an automatic smoke stage that passes empty (no `NO_SMOKE_RESULTS` / `NO_SMOKE_CASES`), but such a smoke is not `verified` and cannot back a promotion.

## Environment requirements (`verify.requirements`)

Automatic cases may need things from the machine, but those needs must be declared in `logos/logos.config.json`. verify checks them **before running any test command**:

```json
{
  "verify": {
    "requirements": {
      "env": ["DB_URL"],
      "commands": ["docker"],
      "checks": [{ "name": "db-ready", "command": "node scripts/check-db.mjs" }]
    },
    "modules": {
      "backend": { "requirements": { "commands": ["mvn"] } }
    }
  }
}
```

- `env`: variable names that must be set and non-empty. `commands`: command names that must resolve on `PATH`. `checks`: read-only commands that must exit 0 within 60 seconds; they run through the same sandbox executor as the test commands.
- With module-scoped verification, the project-level requirements are merged with `verify.modules.<id>.requirements` of the modules whose command groups actually run.
- Order: structure check (`verify_requirements_invalid`) → reconciliation with the active proposal's "Acceptance Criteria" section — every `env:` / `command:` / `check:` entry listed there must be declared (`acceptance_requirement_undeclared`) → precheck (`verify_env_not_ready`).
- Any failure fails the gate without running a test command or reading any results file. Diagnostics name variables but never print their values; a check reports only its exit code or "timeout". These failures do not count as a fix-loop iteration.
- Declaring the entries is part of the proposal's `[code]` work. A case whose platform conditions hold but whose tool is missing must not skip — declare the tool as a check instead.

## Skip classification and platform skips

For the test cases the active proposal added or changed (`SPEC_MERGED.test_change_set`), verify is strict about `skip`:

| Situation | Result |
|-----------|--------|
| `reason_code: "platform-unavailable"` with a non-empty `detail` | Platform skip, accepted and listed in `platform_skipped_cases` |
| Any other skip of a changed case | Case tier mismatch: the gate fails with `case_tier_mismatch` |
| Skip of an existing case outside the proposal, or no active proposal | Still counts as before, with the warning `unclassified_skipped_cases` |

- The only fixes for a tier mismatch: prepare the environment and declare it in `verify.requirements`, or mark the case `[manual]`.
- A merged proposal whose test change set cannot be read fails with `test_change_set_invalid`.
- `openlogos verify --release` applies the strict rule to **all** automatic cases.
- Reporters write a platform skip only when the case's own applicability conditions (platform, user, capability) do not hold, e.g. `{"status":"skip","reason_code":"platform-unavailable","detail":"requires win32"}`. Missing tools are not a platform skip.

## Failed-case rerun and flaky cases

When the results contain failed UT/ST cases, verify reruns those cases **once**, in the same execution environment (the same sandbox copy) as the first run:

- It runs the same configured command again with `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` set to the failed IDs (JSON array) and `OPENLOGOS_VERIFY_RERUN=1`. Each failed case goes only to the command group and stage that produced its result.
- A case that passes on rerun is **flaky**: it counts as passed but is listed separately (`flaky_cases` in JSON, a "Flaky cases" section in the report, `flaky_ids` in the run history), and a passing gate carries the warning `flaky_cases_present`. A case that fails, skips or reports nothing on rerun stays failed.
- Configuration: `verify.rerun_failed: { "enabled": true, "max_cases": 10 }` (the default). More failures than `max_cases` means no rerun; `enabled: false` restores the old behavior.
- What the test entry must do: narrow to the list when it receives `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` (otherwise the rerun runs everything again, which is still correct but slow); keep the failed rows when it exits non-zero (an entry that rolls back or clears the results file on failure leaves nothing to rerun); never write `skip` for a listed case on rerun. Timestamps are not needed for the rerun.
- Flaky does not mean fine — a first run that changes the environment can make the second one pass. Repeatedly flaky cases should be investigated, not left to the rerun.

## Layered and release-level verification

When layered verification is enabled (`verify.layered.enabled`), proposal-level `openlogos verify` only runs this proposal's cases, the affected cases (full tier) and the **main-path** cases, and passes the list to the test entry in `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` (the same variable as slice checkpoints).

- A test case document can list its main-path cases — the ones without which the product is unusable — under a `## Main Path Cases` heading (Chinese projects: `主链路用例`), one case ID per list item. Only automatic UT/ST defined in that document may be listed; the project total is capped by `verify.layered.main_path_max` (default 50). A main-path case that only passes on rerun fails the gate (`main_path_flaky`).
- The test entry should start **only** the files covering the listed cases whenever it receives the list. Results for defined cases outside the list are ignored and counted, with the warning `layered_runner_not_narrowed`; a non-zero exit caused by them still fails the gate.
- `openlogos verify --release` must actually run the tests: it does not inject `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`, runs every automatic case on a clean, fixed commit, and injects `OPENLOGOS_VERIFY_LEVEL=release` into the test commands (proposal-level runs do not). Projects can use it to do release-only preparation such as installing dependencies from the lockfile (`npm ci`); if that fails, the test command should exit non-zero.

## Test entry that selects files from the list

The general way to honor `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS` is a small **test entry script** plus the read-only command `openlogos select-tests`:

```text
openlogos select-tests --include <glob> [--include <glob> …] [--exclude <glob> …] [--format json]
```

The command reads the list only from `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`, looks in the `sourceRoots.test` directories for files matching `--include` (and not `--exclude`), and finds each ID in its hyphen form (`UT-S01-01`) or underscore form (`UT_S01_01`). It never fails the run: when in doubt it does not narrow (`narrowed: false` with a `reason` such as `no_eligible_list` or `ids_not_found`) and exits 0. JSON fields are in [CLI JSON Output](/specs/cli-json-output#select-tests).

| List | Entry behavior |
|------|----------------|
| No list (unset, empty, invalid) | Run the original test command |
| Empty array `[]` | Run zero cases: do not start the framework, truncate the results file to zero lines, exit 0 — even if the command is unavailable |
| Non-empty | `narrowed: true` → load only `files` and filter out unlisted cases inside them before they run; otherwise run the original command |

Rules every entry follows:

- Read the JSON output only, and pass paths as an array — never splice an unquoted `$(openlogos select-tests …)` into a shell command.
- Truncate the results file once before each framework run and set `OPENLOGOS_TEST_RESULTS_RESET=1` so reporters only append.
- Filter by each leaf test's **own name**, not group names or file paths. Reporters never drop results by the list.
- Fall back to the original command when the command is missing, exits non-zero or prints unparsable output, and when the selected paths are too long (30,000 characters on Windows, 200,000 elsewhere). If the operating system still rejects the narrowed launch with `E2BIG`, the entry runs the original command once.
- Keep excluding `[manual]` cases as before.

`spec/test-results.md` (deployed to `logos/spec/` by `init` / `sync`) ships ready-made templates:

| Framework | Entry | In-file filtering |
|-----------|-------|-------------------|
| vitest | Node entry; selected files passed in `OPENLOGOS_SELECTED_TEST_FILES` to a vitest config helper that narrows `include`, `includeSource` and `typecheck.include` | A custom vitest runner marks unlisted leaf tests as not run |
| pytest | Python entry; selected files as positional arguments | `conftest.py` collection hook by the test function's own name |
| jest | Node entry; selected files via `--runTestsByPath` | A jest test environment skips unlisted leaf tests (jest 27 and 30) |
| JUnit 5 / JUnit 4 on Vintage (Maven, Gradle) | Node entry that always runs the project's own test command, without `-Dtest` / `--tests` | A JUnit Platform post-discovery filter by method name; a result listener writes the JSONL |

Java projects need `junit-platform-launcher` visible at test compile time, and Gradle's test command must include `--rerun` (Gradle 7.6+). Projects that already select files their own way can keep their implementation. The [`code-implementor`](/skills/code-implementor) Skill generates the entry together with the shared reporter.
