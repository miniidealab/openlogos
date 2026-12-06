## ADDED — 两档授权语义的「外部环境定义」硬红线条目（external-env-definition）

> 来源变更：external-env-definition（功能规格 §2.130.3；决策 C02）。本节规定 `openlogos init` / `sync` 生成的 AGENTS.md / CLAUDE.md 托管段「两档授权语义」中新增的一条硬红线。既有硬红线（`gate:implement:loop-exhausted`；部署审批 / 晋级；发布级验收；等待人工验收）原样保留，新条目位于硬红线列表末尾、「等待人工验收」条目之后。

### 生成规则

1. 生成位置：「⛔ 变更管理（强制执行）→ 两档授权语义」的硬红线列表末尾，在「等待人工验收」条目之后。生命周期为 `initial` 时，该段整段不生成，本条也不生成；`mixed` 视图按「混合生命周期项目的变更管理条款生成」与其他硬红线一起生成。
2. zh 文案（逐字）：

   ```markdown
   - **硬红线（任何模式、含 `--auto` 都不放行）**：外部环境定义只能由派发部署任务的执行机（如 RunLogos Team 的执行机）提供——它覆盖的环境不再执行仓库登记表上的门禁。AI 不得设置或修改环境变量 `OPENLOGOS_EXTERNAL_ENVIRONMENTS`，不得生成、修改或替换外部环境定义文件，也不得借此改变部署目标或绕过审批、晋级、发布级验收与人工验收；需要按外部定义部署时，由执行机在派发时提供，AI 只按已提供的定义执行。
   ```

3. en 文案（逐字）：

   ```markdown
   - **Hard red line (never auto-passed in ANY mode, including `--auto`)**: an external environment definition may only be supplied by the executor that dispatches the deployment task (e.g. a RunLogos Team executor) — environments it covers no longer run the gates in the repository registry. AI must never set or change the `OPENLOGOS_EXTERNAL_ENVIRONMENTS` environment variable, create, edit or replace an external environment definition file, or use one to change a deployment target or bypass approval, promotion, release-level verification or manual acceptance; when a deployment must follow an external definition, the executor supplies it at dispatch time and AI only executes with the definition already provided.
   ```

4. 托管段的其余文字（含 Guard 机制、变更流程、行为约束、保护范围配置）逐字不变。重复执行 `sync` 零变化。

### 一致性与验证

- 生成结果由 `core-S08-test-cases.md`（UT-S08-111 起）断言：中英两份文案逐字出现在托管段的硬红线列表中，位于「等待人工验收」条目之后；`initial` 生命周期不出现；重复 `sync` 零变化。
- 与 `spec/change-management.md`「外部环境定义硬红线（external-env-definition）」同口径。
