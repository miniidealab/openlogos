## ADDED — 冒烟用例按目标环境列筛选安装态冒烟（0.17.2，smoke-filter-by-target-env）

本组冒烟由 `scripts/run-smoke.js` 自动发现的新 runner `scripts/smoke-filter-by-target-env-0-17-2.mjs` 执行（不修改 `scripts/run-smoke.js`），仅调用本机 `test` 全局安装的 `@miniidealab/openlogos@0.17.2` 入口，不得回退工作区源码。

| 用例 ID | 用例名称 | 前置条件 | 操作步骤 | 预期结果 | 证据 |
|---|---|---|---|---|---|
| SMOKE-core-480 | 0.17.2 安装态双环境冒烟按「目标环境」列筛选与旧 skip 兼容 | 本机全局安装 `@miniidealab/openlogos@0.17.2`（与本次 `test` 部署回执一致）；在源码树外创建一次性隔离临时项目并配置 `staging` 与 `production` 两个环境，清理继承的 `OPENLOGOS_SMOKE_*`、`OPENLOGOS_DEPLOY_*`、`OPENLOGOS_VERIFY_*` 环境变量 | 1. 校验全局 `openlogos --version`、`package.json` 与 `asset-manifest.json` 均为 `0.17.2`；2. 在隔离临时项目中写入含「目标环境」列的 smoke 规格表：`SMOKE-staging-01`（`staging`）、`SMOKE-prod-01`（`production`）与 `SMOKE-common-01`（空/通用），配置 runner 按 `OPENLOGOS_SMOKE_ENV` 输出当前环境 + 通用用例 pass；3. 依次在 `staging` 与 `production` 下执行全局 `openlogos smoke --env <env> --format json`；4. 额外构造旧 runner 在 `staging` 下附带输出不带 `target_environment` 的 `SMOKE-prod-01` skip 行，再次运行 `openlogos smoke --env staging --format json`；5. 清理临时目录 | `staging` 与 `production` 均返回 `gate.result="PASS"`、`defined_count=2`、`coverage_pct=100`、`env_evidence="declared"`；附带旧 skip 行时 `SMOKE-prod-01` 被忽略且仍保持 `PASS` 与 `env_evidence="declared"` | 本次 `deploy_id`、版本号 `0.17.2`、入口 SHA-256、三次 smoke JSON 摘要 |

### 执行窗口与 reporter 要求

- **执行窗口**：仅在活跃提案为 `smoke-filter-by-target-env` 且目标环境为 `test`（未设置 `OPENLOGOS_SMOKE_ENV` 或为 `test`）时执行；窗口外按 `recordSmokeNotApplicable` 写显式 `skip`。
- **reporter**：向 `OPENLOGOS_SMOKE_RESULT_PATH` 写入 `SMOKE-core-480` 记录，含 `id`、`status`、`timestamp`、`duration_ms`、`environment`、`target_environment` 与脱敏证据。
