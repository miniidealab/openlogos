## ADDED — S19 按「目标环境」列筛选冒烟用例（smoke-filter-by-target-env）

针对 Team 需求 #38，新增纯函数单测与真实 CLI 场景测试（落在 `cli/test/s19-smoke-target-env-filter.test.ts`，写 OpenLogos reporter，测试名含对应 ID，`scenario_id="S19"`）。

### 单元测试

| ID | 描述 | 来源 | 前置条件 | 输入 | 预期输出 |
|----|------|------|---------|------|---------|
| UT-S19-138 | 识别中英文「目标环境」列并拆分多环境词元与通配词 | C02、S19 | 含「目标环境」与「Target Environment」表的 Markdown 文本 | 含单环境（`staging`）、多环境（`staging / production`、`test, prod`）、空值、通配词（`all`、`不限`、`-`）与缺列表格 | 单/多环境解析为对应词元列表；空值、通配词与缺列解析为通用用例（`environments: null`） |
| UT-S19-139 | 跨表重置列索引不泄漏且人工行不入自动集合 | C02、S19 | 同文件内前表含「目标环境」列、后表无该列，并混有 `[manual]` 行 | 传入组合 Markdown 内容 | 后表用例不误把对应列当作目标环境（均为通用用例）；`[manual]` 行不进入自动集合 |
| UT-S19-140 | 环境登记表别名归一化匹配与无登记表大小写不敏感匹配 | C02、S19 | 构造含 `test`（aliases: `[local, local-global, staging]`）与 `prod`（aliases: `[production]`）的环境登记表 | 分别在有登记表与无登记表下按 `test` / `prod` / `staging` 过滤 | 有登记表时 `staging`/`local`/`local-global` 均命中 `test`、`production` 命中 `prod`；未匹配登记表的词元不误匹配；无登记表时按大小写不敏感精确匹配；未传 `targetEnv` 时返回全部 |
| UT-S19-141 | 多模块 `resolveSmokeCaseSet` 与目标环境筛选正交组合 | C03、S19 | 双模块（`core` + 独立 smoke 模块 `web`）各含多环境 smoke 规格 | 调用 `resolveSmokeCaseSet` 传入 `targetEnv` 与登记表 | 返回集合严格等于 `模块归属集合 ∩ 目标环境适用集合`，`allDefined` 保留全部自动用例 |
| UT-S19-142 | `checkSmokeCoverage` 按目标环境筛选提案变更 smoke 用例 | EX-19.32、C03 | 提案 `deltas/test/smoke/` 同时新增 `staging` 与 `production` 用例，结果文件仅有 `staging` 用例 | 分别以 `targetEnv="staging"` 与不传 `targetEnv` 调用 `checkSmokeCoverage` | 传 `staging` 时 `changed_case_ids` 仅含预发用例且 PASS；不传 `targetEnv` 时保留全部变更用例并检出未覆盖项 |
| UT-S19-143 | 非目标环境旧 runner skip 行经范围过滤不污染统计与环境证据 | EX-19.31、C03 | 规格含 `staging` 与 `production` 用例；结果含 `staging` pass（带 `target_environment`）与 `production` skip（缺 `target_environment`） | 以 `--env staging` 采集与判定 | `production` skip 行归为范围外忽略；`defined_count=1`、`passed_count=1`、`coverage_pct=100`、`env_evidence="declared"`、Gate PASS |

### 场景测试

| ID | 描述 | 来源 | 前置条件 | 输入/操作 | 预期输出 |
|----|------|------|---------|------|---------|
| ST-S19-42 | 真实 CLI：复现 S97 双环境冒烟，预发与生产分别只运行各自用例均 PASS | Team #38、C02 | 一次性项目登记 `staging` 与 `production`，规格表含 `SMOKE-staging-01`（`staging`）、`SMOKE-prod-01`（`production`）与 `SMOKE-common-01`（空/通用），runner 按 `OPENLOGOS_SMOKE_ENV` 只写当前环境与通用用例结果 | 依次部署并执行 `openlogos smoke --env staging --format json` 与 `openlogos smoke --env production --format json` | 预发 `defined_count=2`（staging+common）、`coverage_pct=100`、PASS；生产 `defined_count=2`（prod+common）、`coverage_pct=100`、PASS；未要求另一环境用例 |
| ST-S19-43 | 真实 CLI：提案含双环境 smoke delta 且兼容旧 runner 输出另一环境 skip 行 | EX-19.31、EX-19.32 | 活跃提案 `deltas/test/smoke/` 新增 `SMOKE-staging-02`（`staging`）与 `SMOKE-prod-02`（`production`），runner 对 `SMOKE-staging-02` 写 pass（`target_environment: "staging"`）、对 `SMOKE-prod-02` 写不带 `target_environment` 的 skip | 执行 `openlogos smoke --env staging --format json` | `gate.result="PASS"`、`changed_cases=["SMOKE-staging-02"]`、`environment_evidence.env_evidence="declared"`、写出 `SMOKE_PASS` |
| ST-S19-44 | 真实 CLI：当前环境无任何适用自动用例时 fail-closed 报 `NO_SMOKE_CASES` | EX-19.30、C03 | 规格表仅有 `SMOKE-prod-01`（`production`），无通用用例与人工用例 | 执行 `openlogos smoke --env staging --format json` | 退出码 1，错误码 `NO_SMOKE_CASES`，不写 `SMOKE_PASS`，记录 aborted 历史 |
