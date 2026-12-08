---
title: PreToolUse Guard
description: How the OpenLogos write guard decides which AI writes need a change proposal — protected content, the Bash / PowerShell post-execution check, recovery, non-exemptable paths, and how each AI host is wired.
---

The OpenLogos guard turns the change-management rule — *no code or spec changes on a launched project without a change proposal* — from a reminder into a tool-level check. It runs as hooks inside the AI host, before (and for shell commands, also after) the AI writes files or runs commands.

This page summarizes the user-facing behavior. The normative definition is `logos/spec/pretooluse-guard.md` (deployed into your project by `init` / `sync`).

## When the guard applies

| Project state | Behavior |
|---|---|
| All modules `initial` | Writes are allowed. Two exceptions: guard's own state under `logos/.openlogos-runtime/` is never writable by tools, and protection-scope changes (`openlogos ignore` / `openlogos exempt` with `add` or `remove`) still need host approval. |
| `launched`, active proposal (`logos/.openlogos-guard` exists) | You may only change things within the proposal's scope. The guard allows writes, with one narrowing in the plan stage: until the plan is approved (`PLAN_APPROVED`), the only delta that may be written is a GUI prototype under `deltas/prd/2-product-design/2-page-design/*.html`. ZCode, Qoder, and WorkBuddy additionally narrow writes by the proposal's current step (`proposal_step`). |
| `launched`, no active proposal | Only **content that goes into version control** is protected (see below). Writes to ignored dependencies, build output, logs, and caches do not need a proposal. Protected writes are blocked, or — for shell commands — reported after execution. |

Create a proposal with `openlogos change <slug>`; that writes the guard file and opens the proposal scope. `openlogos archive <slug>` closes it.

## What counts as protected

When the project is launched, has no active proposal, and the git criterion is in effect (the project root is inside a git work tree, `git` and `node` are available, and the post-check engine is deployed), each target path is checked in this order — the first match wins:

| # | Path | Result |
|---|---|---|
| 1 | Outside the project root | Not protected |
| 2 | Guard's own state: `logos/.openlogos-runtime/` | Protected, cannot be exempted; tool writes are always blocked |
| 3 | Protection-scope sources: every `.gitignore` (any level), `.git/info/exclude`, an in-project `core.excludesFile`, `logos/logos.config.json` | Protected, cannot be exempted |
| 4 | git metadata (the `.git/` directory) | Protected, cannot be exempted |
| 5 | Built-in whitelist — e.g. `logos/changes/`, `logos/logos-project.yaml`, `logos/skills/`, `logos/spec/`, `AGENTS.md`, `CLAUDE.md`, `README*`, host directories written by `sync` (`.claude/`, `.cursor/`, `.opencode/`, `.codex-plugin/`) | Not protected |
| 6 | `guard.exempt` entries (default: `logos/resources/reference/` and `logos/resources/verify/baseline-seed-runs/*/staging/`) | Not protected |
| 7 | Anything under `logos/resources/` | Protected, even if git ignores it |
| 8 | Tracked by git | Protected (including force-added files inside ignored directories) |
| 9 | Ignored by git and untracked | Not protected |
| 10 | Everything else (new files that are neither tracked nor ignored) | Protected |

Steps 2–4 come before the whitelist and `guard.exempt`, so they stay protected even inside a whitelisted or exempt directory (for example `.claude/.gitignore` or `docs/.gitignore` when `docs/` is exempt). With an active proposal, the protection-scope sources and git metadata can be changed like any other in-scope file; `logos/.openlogos-runtime/` stays blocked in every state.

To change what is protected, use [`openlogos ignore` / `openlogos exempt`](/cli/ignore-exempt) — never by editing `.gitignore` or `logos/logos.config.json` directly.

## Edit / Write tools: checked before the write

`Edit`, `Write`, `MultiEdit`, and `NotebookEdit` are checked before they run. A protected target is blocked; the message names the path, why it is protected (tracked file, new unignored file, spec directory, ignore-rule source, git metadata), and the next step — create a proposal with `openlogos change <slug>`. If the target is a dependency or build directory, the message also suggests `openlogos ignore add <pattern>`, which itself needs host approval.

## Bash / PowerShell: light pre-check + content-level comparison after execution

Shell commands cannot be judged reliably from their text, so with the git criterion in effect the guard:

1. **Pre-checks lightly.** Commands are split on `&&`, `||`, `;`, and `|` outside quotes. If a write target can be determined (a redirect target, or a path argument of `rm` / `cp` / `mv` / `mkdir` / `touch` / `chmod` / `chown` and their PowerShell equivalents) and it is protected, the command is blocked before it runs. Targets that cannot be determined (variables, command substitution, globs, `node -e`, scripts, `find -delete`, …) no longer block by themselves.
2. **Takes a snapshot** of protected content before the command runs (read-only commands such as `ls`, `cat`, `git status` may skip it).
3. **Compares content after execution.** When the command finishes, the post-check engine compares the protected content byte for byte with the snapshot. Any unproposed change is reported back to the AI with:
   - the changed files and the type of each change (added / deleted / type changed / content changed);
   - who caused it — this command, or "possibly a background command or a manual edit by the user, ask the user";
   - a recovery command for each recoverable file;
   - the next step: roll the changes back or open a proposal first. Changes that cannot be attributed to this command come with "ask the user, do not roll back on your own".

The recovery command restores one path from the snapshot:

```bash
node "$CLAUDE_PROJECT_DIR/.claude/openlogos/bin/guard-post-check.cjs" restore <record_id> -- <path>
```

(on Cursor the engine is `.cursor/hooks/openlogos-guard-post.cjs`). Restore refuses to run if the file has changed again since the report, so it never overwrites later edits. Files larger than 5 MiB or unreadable at snapshot time are reported as "cannot be restored automatically". The guard never restores anything by itself.

**Standalone `git` / `openlogos` calls are exempt.** A command whose every segment (split on `&&`, `||`, `;`) is a `git`, `openlogos`, or `cd` call is not reported — this covers `git checkout`, `git pull`, `git reset --hard`, `openlogos sync`, and so on. Mixing them with other commands (for example `openlogos sync && node script.js`) removes the exemption; the feedback then suggests splitting the call.

**OpenLogos runtime state is not reported.** Writes under `logos/.runtime/` (for example the archive-watch protocol directory on Windows) are neither reported as overreach nor given a `restore` suggestion, so a background watcher no longer triggers errors during read-only commands. `.gitignore` files and git metadata inside it are still checked.

## Non-git projects and fallback

If the git criterion is not in effect — the project is not a git repository, `git` or `node` is missing, the post-check engine is missing, or the snapshot cannot be taken — the guard falls back to fail-closed rules: a safe-command whitelist, write-pattern detection, path extraction, and blocking whenever a write target cannot be resolved. There is no post-execution check in this mode.

Compound commands are judged **segment by segment**: every segment must pass. `ls && rm -rf src` and `true; rm src/x` are blocked even though `ls` and `true` are harmless. Relative write targets after `cd` / `pushd` are resolved against the effective working directory within the `&&` chain; when that directory becomes uncertain (a variable `cd`, `cd -`, or a chain broken by `;`, `||`, `|`, `&`), any later write segment is blocked. If the fallback was caused by a missing engine, the message tells you to run `openlogos sync`.

## Changing the protection scope needs host approval

`openlogos ignore add|remove` and `openlogos exempt add|remove` change what the guard protects, so they are restricted in every lifecycle and proposal state (`list` is not). They must be run as a standalone call (a `cd` prefix is allowed); compound forms are blocked.

- **Claude Code** — in the `default` or `acceptEdits` permission mode, the guard asks the host to show its native approval prompt for that exact call. In other modes (`bypassPermissions`, `dontAsk`, `auto`, `plan`) or non-interactive runs the host would not prompt, so the call is blocked; run it yourself in the terminal with `! <command>`, or switch to the default permission mode.
- **Cursor** — `beforeShellExecution` returns `ask`; if the host cannot guarantee an approval prompt, the call is denied.
- **ZCode / Qoder / WorkBuddy** — no native approval is wired. On a launched project these shell commands are blocked like any other non-read-only command; run them yourself in a terminal.
- Agreement typed in the chat never counts as approval, and `openlogos next --auto` does not cover protection-scope changes.

## Other human-only commands

The same restricted-command rules (standalone call only, host approval, checked before the safe-command whitelist and the standalone `openlogos` exemption, in every lifecycle and proposal state, never covered by `--auto`) apply to:

| Command | Why it is restricted |
|---|---|
| `openlogos approve …` (any form, including `--help`) | Writes a deployment approval |
| `openlogos deploy … --force-promote "<reason>"` | Bypasses the promotion check (`openlogos deploy` without it is not restricted) |
| `openlogos accept …` (any form, including `--help`) | Records smoke-stage manual acceptance results — only a person may record them |
| `openlogos layered enable` / `openlogos layered disable` (any form, including `--lite`) | Writes `verify.layered.enabled` in `logos/logos.config.json` and changes which cases proposal-level verify runs |

- On **Claude Code** and **Cursor** these go through the host's native approval; the prompt states the effect (for `layered enable --lite`, the tier and what it skips). Modes where the host would not prompt block the call: ask the user to run it in the terminal with `! <command>`, or to record manual results in RunLogos.
- **ZCode / Qoder / WorkBuddy** cannot guarantee an approval prompt, so `openlogos accept` and `openlogos layered enable` / `disable` are refused outright (before any early allow, in every lifecycle) — run them in a terminal. `openlogos layered status` is read-only and not restricted.
- **Codex / OpenCode** have no write interception; the generated instructions tell the AI not to run these commands.
- `openlogos layered enable` / `disable` refuse with `LAYERED_SYNC_REQUIRED` until the project has been synced with the current CLI, so an outdated project guard cannot silently let them through.

## Gated environment registry

`logos/environments.yaml` is normally exempt (operational configuration, no proposal needed). Once its content mentions `promote_from`, `require_approval`, `require_release_pass` or `manual_acceptance` — or contains any backslash — it becomes a **gate policy source** (see [Environments](/specs/environments#guard-rules)):

- the exemption and `guard.exempt` no longer apply, and an active proposal is not a reason to allow writes;
- **Edit / Write** on Claude Code go through native approval in `default` / `acceptEdits` mode and are blocked otherwise;
- **shell commands** that can be determined to write, move or delete the registry (redirects including `>|`, `&>` and PowerShell `*>`, `tee`, `sed -i`, `rm` / `mv` / `cp` targets, quoted or absolute paths) are blocked;
- **read-only access is allowed.** The guard recognizes quotes and complete redirect operators first, then splits the command into segments and tells command names, ordinary arguments and redirect targets apart. Only a write-type command name in a segment that mentions the registry, or a redirect whose target is the registry, counts as a write. So `grep` with `2>/dev/null`, `2>&1`, copying the registry's content into another file, or a search pattern containing `cp` or `>` are allowed. When the command cannot be judged reliably (the registry is mentioned in a heredoc body or command substitution, write targets contain variables or globs, the command runs a shell, interpreter, `xargs`, `find` and the like, or uses grouping), the whole command is refused conservatively.

Claude Code (Bash and PowerShell) and Cursor (darwin and win32) use the same criteria. A registry without any gate field keeps the exemption — the edit that adds the first gate is still allowed.

## Merged spec targets (after merge, before archive)

After `openlogos merge` has written `SPEC_MERGED` for the active proposal, the files it merged (`merge_baseline.targets[]`) may only change through another incremental merge — fix the proposal's delta and run `openlogos merge <slug>` again.

| Host | Behavior |
|---|---|
| Claude Code, ZCode, Qoder, WorkBuddy | Edit / Write to a merged target is refused; the reason names the matching delta file, e.g. `logos/changes/<slug>/deltas/test/core-S01-test-cases.md` |
| Claude Code (Bash / PowerShell) | Reported after execution when a merged target's content drifted |
| Cursor | Reported after the edit or shell command |

Writes under the proposal's own `deltas/` and to non-target files are unaffected; `openlogos merge` / `archive` themselves are not tool calls. If a target was already edited directly, `openlogos merge <slug>` adopts the edit when it matches the new delta's merge result exactly; otherwise `openlogos merge <slug> --restore-drift` saves a patch under `reviews/drift/` and rewrites the target from the delta. See [Change Management](/specs/change-management).

## Paths that can never be exempted

No `guard.exempt` entry and no whitelist can release these:

- every `.gitignore`, at any level;
- `.git/info/exclude` (and an in-project `core.excludesFile`);
- `logos/logos.config.json`;
- git metadata (`.git/` and paths under it);
- guard's own state, `logos/.openlogos-runtime/`.

`openlogos exempt add` rejects such entries, and hand-written invalid entries in the config are skipped with a warning.

## Hook points by host

| Host | Hook points | Guard strength |
|---|---|---|
| **Claude Code** | `SessionStart` (phase context and pending reports); `PreToolUse` on `Edit\|Write\|MultiEdit\|NotebookEdit\|Bash\|PowerShell`; `PostToolUse` on `Bash\|PowerShell\|BashOutput\|TaskOutput\|KillShell\|TaskStop`; `PostToolUseFailure` on `Bash\|PowerShell`; `Stop` | Full: edits are blocked beforehand, shell commands get the pre-check plus the post-execution comparison, protection-scope changes go through native approval |
| **Cursor** (IDE and `cursor-agent` CLI) | `.cursor/hooks.json`: `sessionStart`, `beforeShellExecution` (light pre-check + snapshot), `afterShellExecution` (post-check), `afterFileEdit` (after-the-fact report) | Partial: OpenLogos does not wire `preToolUse`, so file edits are only reported after they happen, never blocked beforehand. Protected content is judged the same way as on Claude Code. With an active proposal, every output redirect in a shell command is checked against the proposal scope via the shared Bash parser — `>` inside quotes or heredoc bodies is not a redirect, relative targets follow `cwd` and `cd`, targets outside the project root (including `/dev/null`) are not judged |
| **ZCode / Qoder / WorkBuddy** | Plugin `hooks/hooks.json`: `SessionStart` and `PreToolUse` | Conservative PreToolUse hard guard: on a launched project, shell commands outside a small read-only set are blocked, and file writes are narrowed by `proposal_step` (only `proposal.md` / `tasks.md` while planning, only `deltas/**` and `tasks.md` while writing deltas). No git criterion and no post-execution check |
| **Codex / OpenCode** | Session context only | No write interception |

`init`, `adopt`, `sync`, and `launch` deploy and refresh these hooks. After upgrading the CLI, run `openlogos sync` in every project, otherwise it keeps the old guard — see [Upgrading from 0.13.x](/getting-started/upgrade-from-0-13).

## Known limits

- The post-check runs after the write: the content has already changed and must be rolled back from the report. Restore works until git garbage-collects the stored objects (two weeks by default).
- Background tasks the host never reports as finished keep their records open; changes during that time are reported once as "ask the user".
- Content that is ignored by git, untracked, outside `logos/resources/`, and not a non-exemptable path is unprotected by design.
- The guard protects against accidental or habitual overreach by an AI, not against an agent that deliberately works around it.

## Related

- [`openlogos ignore` / `openlogos exempt`](/cli/ignore-exempt) — manage the protection scope
- [`openlogos change`](/cli/change) — open a proposal
- [`openlogos sync`](/cli/sync) — redeploy guard scripts and hooks
- [Cursor Plugin](/specs/cursor-plugin) — Cursor asset layout and hooks
- [Change Management](/specs/change-management) — the Delta workflow the guard enforces

## Module ownership, knowledge and background runs

In mixed-lifecycle projects, guard resolves file ownership before applying the corresponding module lifecycle; shared or unowned files remain protected. Use `knowledge apply` for proposal-free knowledge writes that require validation. The managed hook can close stale background-run entries when the host no longer reports them, or after the established expiry. Run `openlogos sync` after upgrading to refresh project hooks.
