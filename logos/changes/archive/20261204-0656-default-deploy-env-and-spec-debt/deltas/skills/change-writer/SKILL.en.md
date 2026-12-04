## ADDED — Proposal default environment means deploy (default-deploy-env-and-spec-debt)

> Source: Team requirement openlogos #28; decision D16 (supersedes the "only decides where to deploy" rule of D15). The authoritative Chinese clarification protocol is `skills/change-writer/SKILL.md`, section「部署决定与提案默认部署环境」.

When the environment registry sets a top-level `proposal_default_env` (and, with module-scoped environments enabled, that environment belongs to the proposal's module), a new proposal **requires deployment to that environment by default** — documentation-only and spec-only proposals included. Decide in this order, identically in every mode including `--auto`:

1. The user explicitly said "do not deploy this time" or named another target environment in this request: follow the user (`source: user`). When not deploying, write the user's reason into "Deployment reason", set "Deployment required: no", and remove the `[deploy]` section that `openlogos change` pre-filled in `tasks.md` (a leftover `[deploy]` section is reported as a deployment decision conflict).
   If the user named a different target environment, deploy there (`source: user`): rewrite "Affected environments", "Deployment reason", and the target of the pre-filled `[deploy]` task so that no pending deploy task still points to the default environment (the deployment consistency check compares only the on/off switch and the presence of `[deploy]`, not the target), and check the deployment method, rollback, and smoke evidence for the chosen environment.
2. Otherwise, with an applicable default environment: deploy to it (`source: policy`). Your own view that the change is docs-only does **not** override the default; do not turn it into an unresolved question.
3. No applicable default environment (not configured, no registry, invalid registry, or the environment does not belong to the proposal's module): decide from the change content as before.

Deployment method, rollback, and smoke evidence are still checked item by item against approved sources. Deploying by default is neither deployment-execution authorization nor public-release authorization. Never write, change, or delete `proposal_default_env` yourself.

Examples: "explicit no-deploy + `--auto`" — the user says "do not deploy, spec-only" and runs with `--auto` → do not deploy. "No override + `--auto`" — the user says nothing about deployment, runs with `--auto`, and a default environment is configured → deploy to the default environment.

English proposals use `## Deployment Impact` with `Deployment required`, `Smoke required`, and `Deployment reason` (`yes` / `no`); since 0.16.45 these fields are read by flow derivation and change-lint exactly like the Chinese section.
