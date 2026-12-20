## ADDED — Antigravity / Pi 宿主守卫就绪态与多宿主配置安装态冒烟（0.17.3，host-guard-status-and-multi-host）

本组冒烟由 `scripts/run-smoke.js` 自动发现的新 runner `scripts/smoke-host-guard-status-0-17-3.mjs` 执行（不修改 `scripts/run-smoke.js`），仅使用本机 `test` 全局安装的 `@miniidealab/openlogos@0.17.3` 入口，不得回退工作区源码。

| 用例 ID | 用例名称 | 前置条件 | 操作步骤 | 预期结果 | 证据 |
|---|---|---|---|---|---|
| SMOKE-core-481 | 0.17.3 安装态多宿主一次性配置、sync 与 1.6.1/1.10.0 守卫 ready 状态 | 本机全局安装 `@miniidealab/openlogos@0.17.3`（与本次 `test` 部署回执一致）；在源码树外创建一次性隔离目录，将 `HOME`、`USERPROFILE` 指向临时目录并设置 `OPENLOGOS_DISABLE_CODEX_PERSONAL_SYNC=1`、`OPENLOGOS_SKIP_CODEX_PLUGIN_INSTALL=1` 与独立 32 位小写十六进制 `OPENLOGOS_GUARD_RUN_ID`，清理继承的 `OPENLOGOS_SMOKE_*`、`OPENLOGOS_DEPLOY_*`、`OPENLOGOS_VERIFY_*` | 1. 校验全局 `openlogos --version`、`package.json`、`asset-manifest.json` 均为 `0.17.3`；2. 在临时目录执行 `openlogos init multi-demo --locale zh --ai-tool claude-code,antigravity,pi` 与两次 `openlogos sync`，核对 `.agents/hooks.json`、`.agents/openlogos/antigravity.cjs`、`.pi/extensions/openlogos.ts`、`CLAUDE.md`、`AGENTS.md` 均存在且 `sync` 幂等；3. 向 `.agents/openlogos/antigravity.cjs` 送入含 `clientVersion: '1.6.1'` 的 `SessionStart` 与 `PreToolUse`，经 `.agents/openlogos/evidence.cjs` 为 `pi` 记录 `1.10.0`（`tui`）启动与检查事件，调用全局 `openlogos status --format json`；4. 人为篡改 `.agents/openlogos/antigravity.cjs` 触发 `asset_drift`，再次调用 `openlogos status --format json`；5. 清理临时目录 | 多宿主一次性 `init` 与 `sync` 成功且资产齐全；实测版本观测到工具检查后 `host_guards.antigravity` 与 `host_guards.pi` 均返回 `reason='ready'`、`unattended_ready=true`；资产被篡改后 `antigravity` 立即转为 `installation='drift'`、`reason='asset_drift'`、`unattended_ready=false` | 本次 `deploy_id`、版本号 `0.17.3`、入口 SHA-256、多宿主配置结果、ready 与 drift 状态摘要 |

### 执行窗口与 reporter 要求

- **执行窗口**：仅在活跃提案为 `host-guard-status-and-multi-host` 且目标环境为 `test`（未设置 `OPENLOGOS_SMOKE_ENV` 或为 `test`）时执行；窗口外按 `recordSmokeNotApplicable` 写显式 `skip`。
- **reporter**：向 `OPENLOGOS_SMOKE_RESULT_PATH` 写入 `SMOKE-core-481` 记录，含 `id`、`status`、`timestamp`、`duration_ms`、`environment`、`target_environment` 与脱敏证据。
