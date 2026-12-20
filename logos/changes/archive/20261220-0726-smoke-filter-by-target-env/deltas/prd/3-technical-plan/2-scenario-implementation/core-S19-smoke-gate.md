## ADDED — 按「目标环境」列筛选冒烟用例（smoke-filter-by-target-env，Team #38）

### 规则与表头解析

1. **列识别**：扫描 `logos/resources/test/smoke/**/*.md` 中的 Markdown 表格时，检查每个表格的表头行（紧邻分隔行或首行）：单元格去首尾空白、反引号与粗体标记后，精确匹配 `目标环境` 或大小写不敏感匹配 `target environment` / `target_environment` 时，将该列记为当前表格的目标环境列。离开当前表格（遇到非 `|` 开头行）即重置列索引，防止跨表泄漏。
2. **多环境与通配**：读取自动 SMOKE 用例行（`parseSmokeFirstCell` 命中且非 `[manual]`）对应目标环境列单元格，去反引号与空白后按 `,`、`、`、`，`、`/` 拆分词元。缺列、空值、或包含通配词（`*`、`all`、`全部`、`所有`、`所有环境`、`不限`、`通用`、`-`、`—`、`无`、`none`、`n/a`，大小写不敏感）时视为**不限定环境（通用用例）**，对所有环境生效；否则记录该用例声明的目标环境词元集合。全文正则回退（无表格用例行）所得 ID 同样视为通用用例。
3. **环境匹配（别名归一化）**：
   - 未传 `--env`（无解析出的 `targetEnv`）时不做环境筛选，保留全部自动用例。
   - 传入 `--env` 且确定 `targetEnv` 时：若存在环境登记表，调用 `resolveEnvironment(environments, token)` 将用例词元归一化为 canonical id 并与 `targetEnv` 比较（词元未命中登记表时退回大小写不敏感精确比对）；若无环境登记表，则直接与 `targetEnv` 做大小写不敏感精确比对。任一词元命中或为通用用例即保留。
4. **消费点与模块范围正交**：
   - **单模块与多模块统一**：多模块启用按模块限定时，先按 `resolveSmokeCaseSet` 算出模块归属集合，再与当前目标环境适用集合取交集（`模块集合 ∩ 环境集合`）；未启用按模块限定时直接以环境适用集合为应覆盖集合 S。
   - **结果行与环境证据**：已定义但不在最终应覆盖集合 S 中的结果行（如旧 runner 输出的其他环境 skip 行）经既有 `filterScopedResults` 归为范围外忽略，不计入 failed/uncovered，也不污染 `evaluateEnvEvidence`；未定义 ID 仍保留原样判定。
   - **提案变更用例检查**：`openlogos smoke` 调用 `checkSmokeCoverage` 时传入当前目标环境与登记表，仅要求适用于当前目标环境的本提案变更 smoke 用例有执行结果；`openlogos verify` 调用 `checkSmokeCoverage` 不传目标环境，仍做全量检查。
   - **空集合与人工用例**：`NO_SMOKE_CASES` 与 `emptyAutoStage` 以当前目标环境筛选后的适用自动用例集合判定；人工 SMOKE（`[manual]`）的跨环境累积语义保持不变。

### 异常与边界

#### EX-19.30：多环境规格中某环境无任何适用自动用例
- **触发条件**：`logos/resources/test/smoke/` 中所有自动 SMOKE 用例均声明为 `production`，无通用用例，且无人工用例；执行 `openlogos smoke --env staging`。
- **期望响应**：筛选后适用自动用例集合为空，fail-closed 以 `NO_SMOKE_CASES` 退出（不误判 0/0 PASS）。
- **副作用**：写 aborted 历史，不写 `SMOKE_PASS`。

#### EX-19.31：旧 runner 为非目标环境用例输出无 target_environment 的 skip 行
- **触发条件**：规格定义 `SMOKE-staging-01`（`staging`）与 `SMOKE-prod-01`（`production`）；在 `staging` 下运行，runner 为 `SMOKE-staging-01` 输出 `pass`（`target_environment: "staging"`），同时为 `SMOKE-prod-01` 输出 `skip`（省略 `target_environment`）。
- **期望响应**：`SMOKE-prod-01` 归为范围外忽略，不计入 `executed`/`skipped`/`missing_case_ids`；`defined_count=1`、`passed_count=1`、`coverage_pct=100`、`env_evidence="declared"`、Gate PASS。
- **副作用**：按正常 PASS 落账。

#### EX-19.32：同一提案新增多环境 smoke delta，在预发冒烟
- **触发条件**：本提案 `deltas/test/smoke/` 同时新增 `SMOKE-staging-01`（`staging`）与 `SMOKE-prod-01`（`production`）；预发冒烟只执行 `SMOKE-staging-01`。
- **期望响应**：`checkSmokeCoverage` 的 `changed_case_ids` 仅保留 `SMOKE-staging-01`，不因 `SMOKE-prod-01` 缺结果报 `smoke_cases_uncovered`，Gate PASS。
- **副作用**：按正常 PASS 落账。

### 追溯

- 来源需求：Team `openlogos #38`；决策：C02、C03、C04；测试：`core-S19-test-cases.md`（UT-S19-138～143、ST-S19-42～44）；安装态冒烟：`core-smoke-test-cases.md`（SMOKE-core-480）。
