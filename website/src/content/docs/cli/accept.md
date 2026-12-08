---
title: "openlogos accept"
description: Record manual acceptance results for the current deployment during the smoke stage. Human-only.
---

`openlogos accept` records the results of **manual** test cases (`[manual]`) for the deployment an environment is currently running. It is used when an environment turns on smoke-stage manual acceptance (`manual_acceptance.enabled: true` in `logos/environments.yaml`) and [`openlogos smoke`](/cli/smoke) is waiting for manual results.

## Synopsis

```bash
openlogos accept --env <id|alias> --deploy <deploy_id> --case <ID>[,<ID>…] --result pass|fail [--note <text>] [--evidence <path>]… [--format json]
```

Run from the project root. No active proposal is required.

## Options

| Option | Description |
|--------|-------------|
| `--env <id\|alias>` | Target environment (required). It must set `manual_acceptance.enabled: true`. |
| `--deploy <deploy_id>` | The deployment the pending list was shown for (required). It must still be the environment's current deployment. |
| `--case <ID>[,<ID>…]` | Manual case IDs (`UT-` / `ST-` / `SMOKE-`); comma-separated and repeatable. Every ID must be on the pending list. |
| `--result pass\|fail` | Result recorded for all the given cases (required). |
| `--note <text>` | Note stored with the result; required with `--result fail`. |
| `--evidence <path>` | Evidence path, recorded as given (repeatable). A missing path only gives the warning `accept_evidence_missing`. |
| `--format json` | Structured JSON envelope. |

## What it does

- Checks, in order: the deployment identity (`--deploy` is the environment's latest deployment), that the deployment is confirmed (`result=done`), that the pending list can be determined, and that every `--case` is on it. The checks are repeated inside the ledger lock; then one `kind=manual` record per case is appended to the local deployment ledger — **all or nothing**.
- The pending list contains the manual cases that are new or changed since the last deployment that passed manual acceptance (all manual cases the first time), plus the environment's `manual_acceptance.regression` cases.
- If the deployment had already passed smoke, the pass expires: in the proposal channel `SMOKE_PASS` is removed, and you re-run `openlogos smoke --env <id>`.
- When every pending case is recorded, re-run `openlogos smoke`; it passes only if all of them passed.

## Human-only

`openlogos accept` is a **guard-restricted command**: manual acceptance results can only come from a person. AI assistants and automation must not run it (in any form, including `--help`). In Claude Code and Cursor the host shows its native approval prompt; Qoder, WorkBuddy and ZCode reject it outright. Run it yourself in a terminal — for example `! openlogos accept …` in Claude Code — or record results in the RunLogos interface. `openlogos next` / `status` show the exact command while the environment is `awaiting-manual-acceptance`, and `--auto` runs stop there.

## Example

```bash
openlogos accept --env staging --deploy 6f1c… --case SMOKE-core-12,SMOKE-core-13 --result pass
openlogos accept --env staging --deploy 6f1c… --case SMOKE-core-14 --result fail --note "export button missing" --evidence shots/export.png
```

## Errors

| Error code | Cause |
|------------|-------|
| `ENV_REGISTRY_NOT_FOUND` / `ENV_REGISTRY_INVALID` / `ENV_REQUIRED` / `ENV_UNKNOWN` | Registry or `--env` problem |
| `ACCEPT_ARGS_INVALID` | `--deploy`, `--case` or `--result` missing or invalid |
| `ACCEPT_NOTE_REQUIRED` | `--result fail` without a non-empty `--note` |
| `ACCEPT_NOT_ENABLED` | The environment does not enable manual acceptance |
| `ACCEPT_NO_DEPLOYMENT` | The environment has no deployment record |
| `ACCEPT_DEPLOY_CHANGED` | `--deploy` is no longer the current deployment |
| `ACCEPT_DEPLOYMENT_UNCONFIRMED` | The current deployment's result is `unknown` / `failed` |
| `ACCEPT_CASE_NOT_PENDING` | A case is not on the pending list, or the list cannot be determined |
| `ACCEPT_LEDGER_WRITE_FAILED` | Writing the ledger (or removing `SMOKE_PASS`) failed; nothing was recorded |

## Related commands

- [`smoke`](/cli/smoke) — Smoke stage with manual acceptance
- [`env`](/cli/env) — `manual_acceptance.waiting` in the environment view
- [Environments](/specs/environments) — `manual_acceptance` and the ledger
