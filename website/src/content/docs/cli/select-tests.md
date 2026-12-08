---
title: "openlogos select-tests"
description: Print the test files that contain the cases verify asked for, so a test entry can load only those files.
---

`openlogos select-tests` is a **read-only** helper for your project's test entry. When verify runs only some cases (for example under [layered verification](/cli/layered) or a failed-case rerun), it passes the list in `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`. This command finds the test files that contain those case IDs, so the entry can start only those files instead of the whole suite.

## Synopsis

```bash
openlogos select-tests --include <glob> [--include <glob> …] [--exclude <glob> …] [--format json]
```

## Options

| Option | Description |
|--------|-------------|
| `--include <glob>` | Candidate test files (repeatable; required to narrow) |
| `--exclude <glob>` | Files to leave out (repeatable; takes precedence over `--include`) |
| `--format json` | Print the result as JSON (the form test entries should read) |

## What it does

- Reads the list only from `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`; there is no argument for it. To try it by hand: `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS='["UT-S01-01"]' openlogos select-tests --include '*.test.ts' --format json`.
- Searches files under `sourceRoots.test` that match `--include` and not `--exclude`, for each ID written with hyphens (`UT-S01-01`) or underscores (`UT_S01_01`). Paths are relative to the current directory.
- When in doubt it does not narrow: `narrowed: false` with a `reason` (`no_eligible_list`, `project_not_found`, `include_missing`, `test_roots_unavailable`, `file_unreadable`, `ids_not_found`), and the entry runs the original test command. An empty list (`[]`) means "run zero cases": `narrowed: true`, `files: []`.
- Exit code is 0 whether or not it narrows; 2 only for usage errors.

```json
{ "command": "select-tests", "data": { "narrowed": true, "reason": null, "detail": null, "eligible_ids": ["UT-S01-01"], "files": ["tests/test_init.py"], "missing_ids": [] } }
```

## Test entries

[Test results](/specs/test-results) has entry templates for **vitest** and **pytest**, **jest** (`--runTestsByPath`), and **JUnit** 5 (and JUnit 4 through Vintage) on Maven or Gradle. The entry reads the JSON (never splice the text output into a shell command), hands the selected paths to the framework and filters out unlisted cases inside them. The code-implementor Skill generates the entry and points verify's test command at it.

## Related

- [`layered`](/cli/layered) — Layered verification and `plan.eligible_test_ids`
- [`verify`](/cli/verify) — Sets `OPENLOGOS_VERIFY_ELIGIBLE_TEST_IDS`
