---
title: Environments
description: The environment registry logos/environments.yaml, the local deployment ledger, smoke environment evidence, promotion, approval and release-level gates, smoke-stage manual acceptance, external environment definitions, and how the guard protects them.
---

OpenLogos can track **where** each version of your project is deployed. You register environments in `logos/environments.yaml`; [`openlogos deploy`](/cli/deploy), [`deploy-done`](/cli/deploy-done) and [`smoke`](/cli/smoke) record every deployment and smoke run in a local ledger; [`openlogos env`](/cli/env) and `status --format json` show the result.

This page summarizes the user-facing behavior. The normative definition is `logos/spec/environments.md` (deployed into your project by `init` / `sync`).

## Opt-in and scope

- Environment management is **opt-in**: it is enabled when `logos/environments.yaml` exists. Without it, `deploy-done`, `smoke` and `status` behave exactly as before. `openlogos deploy` and `openlogos approve` require the registry.
- It is **single-machine**: environment definitions live in the repository (shared), while deployment state and history stay in the local runtime directory and are never committed or synced.
- Projects that do not write `promote_from` / `require_approval` / `require_release_pass` see no gate behavior at all; projects that do not write `manual_acceptance` see no manual-acceptance behavior.

## The registry `logos/environments.yaml`

```yaml
schema_version: 1
proposal_default_env: staging        # optional: default target for proposals that need deployment
environments:
  - id: staging
    name: Staging
    tier: staging
    aliases: [stage, 预发]
    health: https://staging.example.com/healthz
    secrets: [STAGING_DEPLOY_TOKEN]   # variable names only, never values
    deploy:
      mode: script
      script: deploy/deploy.sh
      args: ["{env}", "{ref}"]
  - id: prod
    name: Production
    tier: prod
    aliases: [production, 生产]
    deploy:
      mode: ci
      provider: github-actions
      workflow: deploy.yml
    promote_from: staging
    require_approval: true
    require_release_pass: true        # deploy only commits with a release-level PASS
    manual_acceptance:
      enabled: true                   # smoke-stage manual acceptance
      regression: [SMOKE-core-012]    # manual cases re-checked on every release
```

| Field | Notes |
|-------|-------|
| `schema_version` | Must be `1` |
| `proposal_default_env` | Optional. Must equal an environment `id` exactly (no aliases). New proposals need deployment to this environment by default (see [Proposal default environment](#proposal-default-environment)) |
| `environments[].id` | `^[a-z0-9][a-z0-9-]*$`, unique |
| `name` / `tier` | Required; `tier` is `dev`, `test`, `staging` or `prod` |
| `aliases` | Optional; ids and aliases must be unique case-insensitively |
| `description` / `health` / `version` | Optional; `health` / `version` are http(s) URLs probed by `env check --probe` |
| `secrets` | Optional environment variable **names** the deployment needs |
| `deploy` | Optional deployment configuration — `mode: script \| ci \| agent` plus mode-specific references (`script`, `args`, `workdir`, `timeout_sec`, `provider`, `workflow`, `workflow_ref`, `inputs`, `trigger_script`, `status_script`, `plan_section`). Command strings such as `run` or `shell` are rejected |
| `promote_from` | Optional, only with `deploy`. Another environment's `id`; no self-reference, no cycles |
| `require_approval` | Optional boolean, only with `deploy` |
| `require_release_pass` | Optional boolean, only with `deploy`. `true` requires a release-level verification PASS before deploying (see [Release-level gate](#release-level-gate-require_release_pass)) |
| `manual_acceptance` | Optional object `{ enabled, regression }`. Turns on smoke-stage manual acceptance for the environment (see [Smoke-stage manual acceptance](#smoke-stage-manual-acceptance-manual_acceptance)); `deploy` is not required |

Unknown fields produce the warning `ENV_UNKNOWN_FIELD`. An invalid registry (`ENV_REGISTRY_INVALID`) makes `deploy-done`, `smoke`, `deploy` and `approve` refuse to run (fail-closed); `status` reports `environment_registry_error` instead of crashing. Write `promote_from`, `require_approval` and `require_release_pass` as plain keys — escaped key spellings are rejected.

## Resolving `--env`

- Without a registry, `--env <label>` is a free-form label.
- With a registry, the input is matched against ids, then aliases, case-insensitively; no match is `ENV_UNKNOWN`. `deploy-done` and `smoke` require `--env` once a registry exists (`ENV_REQUIRED`) — there is no "only one environment" default.

## `DEPLOY_DONE` content

`deploy-done --env <id> [--ref <revision>]` and the proposal channel of `openlogos deploy` write the marker as one JSON line:

```json
{"deploy_id":"6f1c…","environment":"staging","ref":"<40-character commit>","ref_source":"explicit","recorded_at":"2026-10-14T08:00:00.000Z"}
```

`ref` is the version actually deployed, or `null` when `--ref` was not given — the current `HEAD` is never assumed. A corrupted non-empty marker makes `smoke` stop with `SMOKE_DEPLOY_MARKER_INVALID`; empty markers from older CLIs are still accepted.

## The deployment ledger `deployments.jsonl`

`logos/.openlogos-runtime/deployments.jsonl` is an append-only local ledger written only by the CLI (AI editing tools are always blocked from this directory):

| `kind` | Written by | Key fields |
|--------|-----------|-----------|
| `deploy` | `deploy-done --env`, `openlogos deploy` | `deploy_id`, `ref` (confirmed version), `ref_requested`, `result` (`done` / `failed` / `unknown`), `channel`, `mode`, `rollback`, `failure_reason`, `log_path` |
| `smoke` | `smoke --env` | `deploy_id`, `ref`, `result`, `env_evidence`, `fresh_results`, `deploy_env_confirmed`, `verified` |
| `approval` | `openlogos approve` | `approval_id`, `ref`, `approver`, `note` |
| `manual` | `openlogos accept` | `deploy_id`, `case_id`, `result` (`pass` / `fail`), `note`, `evidence` |

Smoke records can also be `result=pending` (with `manual_pending`), and carry `manual_passed=true` once all manual cases passed. Deploy records for environments with `require_release_pass: true` carry `release_run_id`; deployments to externally defined environments carry `environment_source`, `external_sha256` and `external_target_sha256`.

A smoke record is **verified** only when the smoke passed, environment evidence is `declared`, the results come from this run (`fresh_results`), the deployed environment is confirmed and the version is known. Only verified smokes count as "this commit passed smoke in this environment" — which is what promotion checks rely on.

From the ledger, every environment gets a `current_ref` (last successful, confirmed version) and a `previous_ref` (the rollback target). Malformed lines are skipped and counted as `corrupt_lines`.

## Smoke environment evidence

- `openlogos smoke --env <id>` runs `smoke.command` with `OPENLOGOS_SMOKE_ENV=<id>`.
- Smoke runners declare the environment they actually checked by writing `target_environment` on each result row.
- If any row names a different environment, the gate fails with `SMOKE_ENV_EVIDENCE_MISMATCH`. If every row declares the right environment the evidence is `declared`; rows without the field give `missing` — the gate still works as before, but the smoke is not `verified`.
- When the environment was deployed again after the proposal recorded its deployment, smoke stops with `SMOKE_DEPLOY_SUPERSEDED`.

## Promotion and approval

- **Promotion** (`promote_from`): deploying commit X to the environment requires a verified smoke of X on the upstream environment, otherwise `DEPLOY_PROMOTION_UNVERIFIED`. Only the direct upstream is checked. `--rollback` skips it; a human can bypass it with `deploy --force-promote "<reason>"`, which is recorded.
- **Approval** (`require_approval: true`): deploying commit X requires an unused approval for X written by [`openlogos approve`](/cli/approve), otherwise `DEPLOY_APPROVAL_REQUIRED` with a ready-to-run approve command. The first successful deployment uses the approval; rollbacks need approval too.
- Both checks run before anything executes and are re-checked after the environment lock is taken. `deploy-done --env` refuses gated environments (`DEPLOY_DONE_GATED_ENV`) — use `openlogos deploy`.
- Unattended `--auto` runs treat "approval missing" and "promotion not satisfied" as hard stops in every mode. The AI cannot approve, force a promotion, switch environment or version, fall back to manual deployment or edit the gated registry to get past them.

## Release-level gate (`require_release_pass`)

- An environment with `require_release_pass: true` is a gated environment. Before deploying commit X, `openlogos deploy` requires X to have a release-level verification PASS **on this machine's platform** — the same judgment as `openlogos verify --release --check --commit X`. Otherwise it stops with `DEPLOY_RELEASE_UNVERIFIED` without executing or writing anything; `details` include `reason` (`no_conclusive_run` / `latest_failed` / `other_platform_only` / `other_commit_only`), `latest_run_id` and the `verify_command` to run.
- Check order, outside the lock and again after taking the environment lock: promotion → release-level verification → approval. `--rollback` skips this check. There is **no bypass flag** — `--force-promote` only bypasses promotion. `--dry-run` shows the run it would rely on as `plan.release_run_id`.
- Deploy records for such environments carry `release_run_id`. `deploy-done --env` refuses them (`DEPLOY_DONE_GATED_ENV`).
- `--auto` treats it as a hard stop ("release-level verification not satisfied"). The only way through is a real `openlogos verify --release` PASS on that commit, run under verify's normal authorization rules; the AI cannot turn the gate off, switch environment or version, use `deploy-done`, or forge release-level runs.
- `openlogos verify --release` injects `OPENLOGOS_VERIFY_LEVEL=release` into the test command (proposal-level runs do not), so a project can, for example, install dependencies from its lock file only in release runs.
- Before relying on the field, make sure the CLI that actually deploys is 0.16.35 or later (`openlogos env show <id> --format json` prints `require_release_pass`); older CLIs only warn about an unknown field.

## Smoke-stage manual acceptance (`manual_acceptance`)

Some checks need a person. Test specs mark them with `[manual]` or `[manual/<platform>]` in the first cell of a `UT-*` / `ST-*` / `SMOKE-*` row (see [Test Results Format](/specs/test-results)). Manual SMOKE cases never enter the automated set and need no runner.

| Field | Default | Meaning |
|-------|---------|---------|
| `manual_acceptance.enabled` | `false` | Run manual cases in this environment's smoke stage |
| `manual_acceptance.regression` | `[]` | Manual case IDs (`UT-` / `ST-` / `SMOKE-`) re-checked on every release |

- `manual_acceptance` does **not** make an environment gated and does not require `deploy`; it does not affect approval, promotion or `deploy-done`.
- When enabled and the automated stage passed, smoke computes the pending list for the current deployment: manual cases that are new or changed since the last deployment that passed manual acceptance (all manual cases the first time), plus the regression cases. Then:
  - some cases have no recorded result → `gate.result=PENDING` (`manual_acceptance_pending`, exit code 1); the ledger records `result=pending`;
  - all recorded as `pass` → PASS, recorded with `manual_passed=true`;
  - any `fail`, a list that cannot be determined (for example an unconfirmed deployment), or an invalid regression ID → FAIL (`manual_cases_failed`, `manual_scope_unresolved`, `manual_regression_unresolved`).
- A person records results with `openlogos accept --env <id> --deploy <deploy_id> --case <ID>[,<ID>…] --result pass|fail [--note <text>] [--evidence <path>]…` (`fail` requires `--note`). Results are bound to the current deployment, re-checked inside the ledger lock and written all-or-nothing. Then run `openlogos smoke` again.
- `next` / `status` show the resident state `awaiting-manual-acceptance` with the remaining cases and the accept command; `--auto` never passes it.
- Recording a result after a pass expires that pass: `accept` removes `SMOKE_PASS`, `archive` checks the ledger for this deployment's own latest valid conclusion (`smoke_pass_expired`), and promotion only counts unexpired passes.
- Environments with manual acceptance turned off list the "manual cases not executed" in the smoke report and JSON without blocking. Projects that only have manual cases get an empty automated pass instead of `NO_SMOKE_RESULTS` / `NO_SMOKE_CASES`.

## Proposal default environment

- `proposal_default_env: <id>` means **new proposals need deployment to this environment by default** — documentation-only and spec-only proposals included. Only the user's own words override it ("don't deploy this time", or another target environment); the AI concluding that deployment is unnecessary does not.
- `openlogos change` pre-fills the proposal's Deployment Impact (deployment required, the affected environment, a deployment-reason placeholder with the environment id) and the `[deploy]` section of `tasks.md`. Without an applicable default, the templates are unchanged.
- It does not decide the deployment method, rollback or smoke evidence, does not authorize execution or public release, and does not change promotion or approval checks. With [module-scoped environments](#environment-ownership-in-multi-module-projects) it only applies to the module that owns the environment.
- The field is not guard-protected and needs no proposal, but the AI never writes, changes or deletes it — only the user sets it. Remove it to go back to deciding deployment per proposal.

## External environment definitions (`OPENLOGOS_EXTERNAL_ENVIRONMENTS`)

A runner that dispatches deployment jobs (for example a RunLogos Team runner) can supply environment governance from outside the repository.

- `OPENLOGOS_EXTERNAL_ENVIRONMENTS` holds the **absolute path** of a JSON file with `schema: "openlogos/external-environments@1"`, a `source` label and `environments[]`. Each environment may only contain `id`, `name`, `tier`, `aliases`, `description`, `health`, `version` and `secrets`; deployment configuration or gate fields (`deploy`, `promote_from`, `require_approval`, `require_release_pass`, `manual_acceptance`, a top-level `proposal_default_env`) make the file invalid.
- Environments are merged by `id`: governance fields come from the external file, `deploy` comes from the repository, and repository-only environments are kept as they are. `proposal_default_env` and module ownership are read from the repository only. The CLI never rewrites `logos/environments.yaml`.
- External definitions carry **no gates**: for the environments they cover, the repository's approval, promotion, release-level and manual-acceptance fields do not apply — the dispatcher checks those before dispatching.
- Fail-closed: an unloadable file gives `ENV_EXTERNAL_INVALID`; invalid or conflicting fields give `ENV_REGISTRY_INVALID`. Commands refuse instead of falling back to the repository definition.
- `env list` / `env show` mark each environment's `source` (`repo` / `external` / `merged`), its target fingerprint and the file digest. Deploy records and deployment reports record the source. Promotion, approval use, current version and rollback only count records with a compatible source. Log masking uses the union of repository and external secret names.
- **External definitions can only be provided by the runner that dispatches the deployment job.** The AI must never set or change `OPENLOGOS_EXTERNAL_ENVIRONMENTS`, or create, edit or replace an external definition file, in any mode including `--auto`, and must not use it to change the deployment target or get around approval, promotion, release-level or manual acceptance.
- With the variable unset, every command behaves exactly as before.

## Guard rules

- `logos/environments.yaml` is a built-in default of `guard.exempt`: as operational configuration it can be edited without a change proposal. Projects that configured `guard.exempt` explicitly need `openlogos exempt add logos/environments.yaml` to get this.
- Once the registry contains `promote_from`, `require_approval`, `require_release_pass` or `manual_acceptance` (or any backslash, since the guard cannot then prove there is no gate), it becomes a **gate policy source**: the exemption no longer applies, an active proposal is not enough, and direct AI edits, deletes or moves go through the host's native approval (blocked in non-interactive modes).
- Shell commands that only read a gated registry (for example queries with `2>/dev/null`, or `grep` patterns containing `cp` or `>`) are allowed; only commands that write, move or delete it count as writes.
- `openlogos approve`, `openlogos deploy --force-promote` and `openlogos accept` (in any form) are guard-restricted commands that only a human can authorize.
- `deploy` only executes tracked repository scripts and workflows, which the guard already protects — changing what a deployment runs always requires a change proposal.

## Related

- [`env`](/cli/env) · [`deploy`](/cli/deploy) · [`approve`](/cli/approve) · [`deploy-done`](/cli/deploy-done) · [`smoke`](/cli/smoke) · [`verify`](/cli/verify)
- [Test Results Format](/specs/test-results) · [Change Management](/specs/change-management) · [PreToolUse Guard](/specs/pretooluse-guard)
- [deployment-designer](/skills/deployment-designer) · [deployment-executor](/skills/deployment-executor)

## Environment ownership in multi-module projects

`deployment_gates.<module>.environments` declares which registry environments belong to a module. Smoke can select a target module and apply `smoke.modules.<id>` overrides. A dedicated module command uses module-prefixed smoke specs. Version-context smoke keeps deployment identity without changing unrelated proposal milestones.
