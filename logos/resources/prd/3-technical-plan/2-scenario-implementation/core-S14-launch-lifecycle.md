
# S14: 切换到 launched 生命周期 — 时序图

```mermaid
sequenceDiagram
    participant U as User
    participant C as OpenLogos CLI

    U->>C: Step 1: openlogos launch core
    C->>C: Step 2: 检查模块 bootstrap 字段
    alt bootstrap=adopted 或历史 skipped
        C->>C: Step 3: 豁免 Initial 文档门禁，直接放行
    else bootstrap=normal
        C->>C: Step 3: 校验 verify 报告
        C->>C: Step 4: 校验部署与 smoke 门禁
    end
    C->>C: Step 5: 标记模块 lifecycle=launched
    C->>C: Step 6: 合并刷新 AI 指令与策略托管片段
    C-->>U: Step 7: 输出 launch 结果
```

## 步骤说明
1. **用户**请求 launch。
2. **CLI** 检查模块 `bootstrap` 字段。
3. **CLI** 若 `bootstrap: adopted` 或历史 `skipped`，豁免 Initial 文档门禁，直接放行（不依赖 `lifecycle` 值）；否则检查验收报告。
4. **CLI**（仅 normal bootstrap）检查部署和 smoke 要求。
5. **CLI** 更新模块生命周期。
6. **CLI** 更新 AI 资产；刷新根目录 `AGENTS.md` / `CLAUDE.md` 时必须只替换 OpenLogos 托管片段，保留用户自定义配置。
7. **CLI** 输出结果。

## 异常用例
### EX-2.1: verify 未通过
- **触发条件**：缺少 PASS 验收报告（仅 normal bootstrap）。
- **期望响应**：拒绝 launch。

### EX-2.2: bootstrap=adopted 或历史 skipped 的模块跳过 Initial 文档门禁
- **触发条件**：模块 `bootstrap: adopted`，Initial 文档不存在。
- **期望响应**：不检查 Initial 文档，直接进入 launched 状态（不依赖当前 `lifecycle` 值）；输出提示说明是存量项目接入模式。
- **副作用**：`lifecycle` 更新为 `launched`，AI 指令文件托管片段更新为 launched 规则，托管片段外用户内容保留。

### EX-6.1: AI 指令文件 marker 不完整
- **触发条件**：launch 刷新 AI 指令时发现 `AGENTS.md` / `CLAUDE.md` 存在不完整 OpenLogos marker。
- **期望响应**：拒绝刷新指令文件并提示用户修复 marker。
- **副作用**：不得覆盖用户指令文件。

### EX-1.1: 指定模块不存在
- **触发条件**：`openlogos launch <module>` 传入的模块 id 未在 `logos-project.yaml` 的 `modules` 中注册。
- **期望响应**：输出「模块不存在」错误（`launch.moduleNotFound`）并以非零码退出，不进入门禁校验与 lifecycle 变更。
- **副作用**：不修改任何文件（`logos-project.yaml`、AI 指令文件、Skill 资产均不变）。

### EX-1.2: 多模块未指定 --module
- **触发条件**：注册表存在 ≥2 个模块，用户执行 `openlogos launch` 未带模块参数（无法唯一确定目标）。
- **期望响应**：输出「请指定模块」错误（`launch.multiModuleError`，列出可选模块 id）并以非零码退出；空注册表（0 模块）则输出「无已注册模块」错误退出。
- **副作用**：无文件被修改。

### EX-5.1: 模块已 launched（幂等）
- **触发条件**：目标模块 `lifecycle` 已为 `launched`，再次执行 `openlogos launch <module>`。
- **期望响应**：不重复推进状态——normal bootstrap 模块输出「模块已 launched」提示（`launch.moduleAlreadyLaunched`）并以零码正常返回（no-op）；adopted bootstrap 模块幂等刷新 AI 指令与 Skill 资产后正常返回，不改写 `lifecycle`。
- **副作用**：`lifecycle` 值不变；normal 分支不触发任何写入，adopted 分支仅幂等刷新托管片段与资产、不产生语义漂移。

## S14 Registry 驱动的 ZCode launched 资产刷新时序

### 场景目标

模块切换到 launched 生命周期时，CLI 通过 Adapter Registry 选择已配置宿主并原子刷新 ZCode 的 launched 指令、Skills、Agents、AGENTS 托管片段与 Hooks；normal/adopted 两种 bootstrap 均保持原门禁语义，重复 launch 不产生漂移。

### 参与者

- **用户**：授权模块进入 launched。
- **Launch Command**：执行模块门禁、状态提交与结果汇总。
- **Adapter Registry**：解析配置并选择能力匹配的 Adapter。
- **ZCode Adapter**：规划 launched 资产变体。
- **Managed Asset Transaction**：预检、原子刷新和回滚。

### 前置条件

- 目标模块存在且 bootstrap/lifecycle 状态可解析。
- normal 模块满足既有 verify、部署与 smoke 门；adopted 模块按既有豁免规则执行。
- ZCode 仅在 `aiTool` 明确选择 `zcode` 或 `all` 展开包含它时参与刷新。

### 成功后置条件

- 模块 lifecycle 与 ZCode launched 资产一致，不出现一方成功、一方失败。
- 根 `AGENTS.md` 只更新 OpenLogos 托管片段；用户内容和非 OpenLogos ZCode 资产保留。
- 输出提示新建 ZCode session 以装载新的 Hook/指令快照。

### 时序图

```mermaid
sequenceDiagram
    actor U as 用户
    participant L as Launch Command
    participant R as Adapter Registry
    participant Z as ZCode Adapter
    participant T as Managed Asset Transaction

    U->>L: Step 1: launch <module>
    L->>L: Step 2: 校验模块与 bootstrap 门禁
    L->>R: Step 3: expand(config.aiTool)
    R-->>L: Step 4: 稳定 Adapter 列表
    L->>Z: Step 5: planAssets(lifecycle=launched)
    Z-->>T: Step 6: launched 差异计划
    T->>T: Step 7: 预检 owner、marker、frontmatter 与 hooks JSON
    alt 预检和写入成功
        T->>T: Step 8: 原子刷新并读回
        T-->>L: Step 9: updated/unchanged/preserved
        L->>L: Step 10: 提交 lifecycle=launched
        L-->>U: Step 11: 输出结果与新 session 提示
    else 任一冲突或写入失败
        T->>T: Step 8E: 回滚暂存
        T-->>L: Step 9E: blocked/error
        L-->>U: Step 10E: 非零退出且 lifecycle 不变
    end
```

### 步骤说明

1. 用户指定唯一模块；多模块缺参、未知模块仍按既有规则拒绝。
2. normal 分支验证验收链；adopted/历史 skipped 分支仅应用既有 Initial 豁免，不豁免资产安全预检。
3. Launch Command 不再写死宿主分支，而向 Registry 请求配置集合。
4. Registry 去重并保持确定顺序，既有四宿主行为不变。
5. ZCode Adapter 根据 capability manifest 选择 launched 模板。
6. 计划覆盖插件 manifest、Skills、Commands、Agents、Hooks/runtime 与根 AGENTS 托管片段。
7. 不完整 marker、未知 owner、非法 frontmatter 或 Hook 配置立即阻断。
8. 仅预检全通过后替换托管资产；不得镜像删除用户文件。
9. 结果区分 updated、unchanged、preserved 和 blocked。
10. lifecycle 提交必须晚于全部已选 Adapter 成功；失败保持旧值。
11. 成功输出 ZCode 资产位置与新 session 生效提示。

### 异常与边界

#### EX-ZC-1：已 launched 的 normal 模块

- **触发条件**：normal 模块已为 launched，再次执行 launch。
- **期望响应**：保持既有零码 no-op 行为，不刷新任何宿主。
- **副作用**：Registry 不得让 ZCode 改变该兼容语义。

#### EX-ZC-2：已 launched 的 adopted 模块

- **触发条件**：adopted 模块重复 launch，托管 ZCode 资产可能落后。
- **期望响应**：经 Registry 幂等刷新 launched 资产，lifecycle 值不改写。
- **副作用**：用户配置和托管片段外内容保持原样。

#### EX-ZC-3：ZCode 资产冲突

- **触发条件**：目标路径已存在不同 owner 文件，或 AGENTS marker 不完整。
- **期望响应**：阻断整个 launch 事务，列出精确路径和修复建议。
- **副作用**：lifecycle、既有资产及其它宿主资产保持提交前状态。

### 追溯

- 需求：S14 launched 刷新与兼容性验收。
- 架构：28.2 Adapter Registry、28.3 资产规划与原子部署。
- 测试：UT-S14-06～UT-S14-09、ST-S14-19～ST-S14-20。

## S14 Registry 驱动的 Qoder launched 资产刷新时序

### 场景目标

模块进入 launched 时，经 Registry 原子刷新 Qoder launched 指令、Skills、Commands、Agents 与 Hooks；所有已选 Adapter 成功后才提交 lifecycle，重复执行幂等。

### 参与者

- **用户**：授权 launch。
- **Launch Command**：校验门禁并持有 lifecycle 提交。
- **Adapter Registry**：选择已配置 Adapter。
- **Qoder Adapter**：规划 launched 资产。
- **Managed Asset Transaction**：预检、刷新或回滚。

### 前置条件

- module/bootstrap/lifecycle 可解析；normal/adopted 分支满足既有门禁。
- 仅 `aiTool=qoder` 或 `all` 展开包含 Qoder 时参与。

### 成功后置条件

- lifecycle 与 Qoder launched 资产一致。
- 用户 settings、其它插件和 AGENTS marker 外内容不变。
- 结果提示以新 Qoder CLI session 装载刷新快照。

### 时序图

```mermaid
sequenceDiagram
    actor U as 用户
    participant L as Launch Command
    participant R as Adapter Registry
    participant Q as Qoder Adapter
    participant T as Managed Asset Transaction
    U->>L: Step 1: launch <module>
    L->>L: Step 2: 校验 module/bootstrap 门禁
    L->>R: Step 3: expand(config.aiTool)
    R-->>L: Step 4: 稳定 Adapter 列表
    L->>Q: Step 5: planAssets(launched)
    Q-->>T: Step 6: launched 差异计划
    T->>T: Step 7: 校验 owner/marker/manifest/hooks/frontmatter
    alt 全部成功
        T->>T: Step 8: 原子刷新并读回
        T-->>L: Step 9: DeployResult
        L->>L: Step 10: 提交 lifecycle=launched
        L-->>U: Step 11: 结果与新 session 提示
    else 冲突或失败
        T->>T: Step 8E: 回滚
        T-->>L: Step 9E: blocked/error
        L-->>U: Step 10E: 非零退出；lifecycle 不变
    end
```

### 步骤说明

1. 用户指定唯一 module。
2. normal 与 adopted/历史 skipped 只沿用既有门禁，不因 Qoder 改义。
3. Launch Command 只调用 Registry，不手写宿主判断。
4. Registry 稳定去重，历史未选择 Qoder 时不加入。
5. Qoder Adapter 根据 capability 选择 launched 模板。
6. 计划覆盖插件、Skills、Commands、Agents、Hooks/runtime 与 AGENTS managed block。
7. 任一非法或 owner 冲突在首个提交前阻断。
8. 事务只替换托管目标，不镜像删除用户文件。
9. 结果区分 updated/unchanged/preserved/blocked。
10. lifecycle 提交晚于所有 Adapter 成功。
11. 成功提示重开 Qoder CLI session。

### 异常与边界

#### EX-QD-S14-1：normal 已 launched
- **触发条件**：normal module 已 launched，再次执行。
- **期望响应**：保持既有零码 no-op，不因 Qoder 强制刷新。
- **副作用**：所有资产不变。

#### EX-QD-S14-2：adopted 已 launched
- **触发条件**：托管 Qoder 资产落后，重复 launch。
- **期望响应**：幂等刷新差异，lifecycle 值不重复改写。
- **副作用**：用户资产 preserved。

#### EX-QD-S14-3：Qoder 资产失败
- **触发条件**：模板缺失、owner 冲突或读回失败。
- **期望响应**：回滚整个已选 Adapter 事务。
- **副作用**：lifecycle 与其它宿主资产保持提交前状态。

### 追溯

- 需求：S14 Qoder launched 刷新验收。
- 架构：29.6 资产事务与提交顺序。
- 测试：UT-S14-10～UT-S14-13、ST-S14-21～ST-S14-22。

## S14 WorkBuddy launched 插件刷新与提交时序

### 场景目标

`launch` 经 Registry 刷新 WorkBuddy launched 指令和插件组件，只有全部 Adapter 成功后才提交 lifecycle。

### 主时序

```mermaid
sequenceDiagram
    actor U as 用户
    participant L as Launch Command
    participant R as Adapter Registry
    participant W as WorkBuddy Adapter
    participant T as Managed Asset Transaction
    U->>L: launch <module>
    L->>L: 校验 module/bootstrap 门禁
    L->>R: expand(config.aiTool)
    R-->>L: 稳定 Adapter 列表
    L->>W: planAssets(launched)
    W-->>T: launched 差异 + preserved 边界
    alt 全部成功
        T->>T: 原子刷新并读回
        T-->>L: DeployResult
        L->>L: 最后提交 lifecycle=launched
        L-->>U: 结果、记忆未触碰、新 session 提示
    else 冲突或失败
        T->>T: 回滚
        T-->>L: blocked/error
        L-->>U: 非零退出；lifecycle 不变
    end
```

### 步骤与不变量

1. normal、adopted 和历史 skipped 继续沿用既有 launch 门禁；WorkBuddy 不改变语义。
2. Registry 只返回配置选择的 Adapter；历史配置未选 WorkBuddy 时不得刷新其资产。
3. launched 计划覆盖托管指令、Skills、Commands、Agents、Hooks/runtime，不包含 settings、其它插件和原生记忆。
4. 全部目标预检、提交和读回成功后才写 lifecycle；任一 Adapter 失败回滚整体事务。
5. adopted + launched 重复执行只刷新差异并以 `unchanged` 收敛，不重复安装、不改写用户资产。

### 异常

- `EX-WB-S14-1`：normal 已 launched 时保持既有零码 no-op。
- `EX-WB-S14-2`：adopted 已 launched 且托管资产落后时幂等刷新，lifecycle 不重复改写。
- `EX-WB-S14-3`：WorkBuddy 模板、owner 或读回失败时回滚所有已选 Adapter，lifecycle 不变。

### 追溯

- 需求：S14 WorkBuddy launched 刷新验收。
- 架构：30.4 生命周期与事务顺序。
- 测试：UT-S14-14～UT-S14-17、ST-S14-23～ST-S14-24。

## S14 Cursor launched 资产注册表驱动刷新时序

### 场景目标

`launch` 经 Adapter Registry 刷新 Cursor launched 指令、Skills（含 commands 形式）、change-reviewer subagent 与 hooks 托管条目，并完成尚未迁移项目的托管 `.mdc` 清理；全部 Adapter 成功后才提交 lifecycle。

### 前置与后置条件

- 前置：项目处于可 launch 状态且 `aiTool` 含 `cursor`。
- 成功后置：launched 版指令与资产落盘并读回成功，lifecycle 提交，用户资产不变。
- 失败后置：资产回滚、hooks 回退、`.mdc` 保留，lifecycle 不提交。

### 主时序

```mermaid
sequenceDiagram
    actor U as 用户
    participant C as OpenLogos CLI
    participant R as Adapter Registry
    participant A as Cursor Adapter
    participant T as Managed Asset Transaction
    U->>C: openlogos launch
    C->>R: 列出配置宿主
    R-->>C: 含 cursor 的稳定列表
    C->>A: planAssets(launched)
    A-->>T: launched 指令 + Skills + subagent + hooks 条目 + .mdc 清理
    T->>T: 暂存 → 校验 → 原子替换 → 读回
    alt 全部 Adapter 成功
        C->>C: 提交 lifecycle
        C-->>U: launched 刷新汇总 + 新 session 提示
    else 任一失败
        T->>T: 回滚；lifecycle 不提交
        C-->>U: 失败宿主与精确目标
    end
```

### 步骤与不变量

1. launch 与 sync 共用同一 Adapter 计划路径，只是资产内容切换为 launched 策略版本；CLI 无 cursor 专属分支。
2. adopted + launched 重复执行幂等，以 `unchanged` 收敛；用户 rules/skills/hooks 条目与项目资产字节不变。
3. 其余宿主 launched 刷新行为不变，由既有回归锁定。
4. lifecycle 提交严格后置于全部 Adapter 成功。

### 异常

- `EX-CU-S14-1`：Cursor 资产刷新失败 → lifecycle 不提交，已成功宿主的资产不撤销但版本戳/lifecycle 状态如实报告。
- `EX-CU-S14-2`：hooks.json 在 launch 时不可解析 → 本宿主失败，零写入。

### 追溯

- 需求：S14 Cursor launched 刷新验收。
- 架构：46.5 生命周期与事务顺序。
- 测试：UT-S14-18～UT-S14-21、ST-S14-25～ST-S14-26。

## S14 多模块 initial 模块的 launch 前置（module-scoped-phase-reports）

> 来源变更：module-scoped-phase-reports（决策 C01）。判据见功能规格 §2.99.3、§2.99.8。本节只改 normal bootstrap 模块在主时序 Step 3、Step 4 的取证来源；bootstrap=adopted / 历史 skipped 的豁免（EX-2.2）不变。

### 场景目标

多模块项目中，`openlogos launch <m>` 对 initial 模块 m 只认 m 自己的模块报告，避免其他模块的共用报告让 m 在未验收、未部署、未冒烟时被放行；Gate 只读 Summary 表的 Gate 行，失败信息中的 `PASS` 字样不会被误判为通过。

### 参与者

- **用户**：执行 `openlogos launch <m>`。
- **openlogos CLI**（`cli/src/commands/launch.ts`）：校验前置、切换 lifecycle、刷新 AI 资产。
- **本地文件系统**：`logos-project.yaml`、`logos/resources/verify/` 下的模块报告与共用报告。

### 前置条件

- `logos-project.yaml` 登记了两个及以上模块；目标模块 m 为 `lifecycle: initial`、`bootstrap: normal`。

### 成功后置条件

- 模块报告满足判据时 m 切为 `launched`，AI 资产按既有规则刷新；不满足时拒绝且零写入。

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户
    participant C as openlogos CLI
    participant FS as 本地文件系统

    U->>C: Step 1: openlogos launch team
    C->>FS: Step 2: 读取 logos-project.yaml（多模块、team 为 initial / normal）
    C->>FS: Step 3: 读 team-acceptance-report.md 的 Gate 3.5 行
    alt 缺失或 Gate 不为 PASS
        C-->>U: EX-MR.1：拒绝，点名缺失或未通过的模块报告
    else Gate 3.5 PASS
        C->>FS: Step 4: 需要部署时检查 team-deployment-report.md 存在；需要冒烟时读 team-smoke-report.md 的 Gate 3.8 行
        alt 部署报告缺失或冒烟未通过
            C-->>U: EX-MR.2 / EX-MR.3：拒绝，零写入
        else 全部满足
            C->>C: Step 5: 刷新 AI 资产后标记 team lifecycle=launched
            C-->>U: Step 6: 输出 launch 结果
        end
    end
```

### 步骤说明

1. **用户**执行 `openlogos launch team`。
2. **CLI** 读取 `logos-project.yaml`，确认是多模块项目且 team 为 initial、normal bootstrap。单模块项目按主时序原逻辑读共用报告，本节不适用。
3. **CLI** 用共享判定（功能规格 §2.99.3）读 `logos/resources/verify/team-acceptance-report.md`：只看 Summary 表「模块 / Module」行是否为 `team`、`**Gate 3.5**` 行是否为 `**PASS**`。共用 `acceptance-report.md` 不参与判定。
4. **CLI** 按 `moduleDeploymentRequired` / `moduleSmokeRequired`：需要部署时检查 `team-deployment-report.md` 是普通文件且非空；需要冒烟时读 `team-smoke-report.md` 的「模块」行与 `**Gate 3.8**` 行。
5. **CLI** 按既有顺序刷新 AI 资产，全部成功后提交 `lifecycle: launched`。
6. **CLI** 输出 launch 结果。

### 异常与边界

#### EX-MR.1：只有共用验收报告

- **触发条件**：共用 `acceptance-report.md` Gate PASS，`team-acceptance-report.md` 不存在（或 Gate 行为 FAIL、缺 Gate 行）。
- **期望响应**：拒绝 launch，退出码 1，错误信息点名 `logos/resources/verify/team-acceptance-report.md`。
- **副作用**：无（lifecycle、AI 资产均不写）。

#### EX-MR.2：只有其他模块的部署报告

- **触发条件**：team 需要部署；共用 `deployment-report.md` 与 `core-deployment-report.md` 存在，`team-deployment-report.md` 不存在。
- **期望响应**：拒绝 launch，错误信息点名 `team-deployment-report.md`。
- **副作用**：无。

#### EX-MR.3：错误信息中出现 PASS

- **触发条件**：`team-smoke-report.md` 的 Gate 3.8 行为 FAIL，失败用例的错误信息里含 `PASS` 字样。
- **期望响应**：判为冒烟未通过并拒绝 launch。
- **副作用**：无。

#### EX-MR.4：报告不属于本模块或不是合格文件

- **触发条件**：`team-smoke-report.md` Gate PASS 但「模块」行缺失或为 `core`（如旧版 CLI 按配置的 `report_path` 写入的共用报告）；或 `team-deployment-report.md` 是同名目录。
- **期望响应**：拒绝 launch，错误信息点名该路径。
- **副作用**：无。

### 追溯

- 需求：「S11/S13/S14/S19/S21/S42 多模块 initial 模块按模块阶段报告验收补充」AC-MOD-REPORT-06。
- 功能规格：§2.99.3、§2.99.8。
- 测试：UT-S14-22 起、ST-S14-27 起。

## S14 上线时刷新 Antigravity 与 Pi 的守卫规则

### 场景目标

保证生命周期切换与项目说明、技能、入口相互一致。

### 参与者

用户、launch、模块生命周期视图、资产事务。

### 前置条件

原有上线前置条件通过，项目选用了一个或两个新宿主。

### 成功后置条件

切换成功后以切换后的实际模块视图生成说明，重开会话时读取最新阶段，存量重复执行不破坏用户文件。

### 时序图

```mermaid
sequenceDiagram
    participant L as launch
    participant M as 模块视图
    participant T as 资产事务
    participant P as 项目
    L->>M: 构造拟上线后的生命周期视图
    M-->>L: 单模块或混合视图
    L->>T: 按已选宿主准备规则和入口
    T->>P: 检查归属，替换并读回
    alt 资产全部就绪
        L->>P: 提交目标模块生命周期和同步戳
        L-->>L: 提示重新加载并核实状态
    else 刷新或最终提交失败
        T->>P: 逆序恢复原文件和标记
    end
```

### 步骤说明

1. 保留现有首次上线门禁和已接入项目重复 launch 语义。生成规则使用拟切换后的视图，不能提前实际写成 launched。
2. 共享技能与 AGENTS.md 只更新一次。用户禁用项保持原样，明确提示该端未就绪。
3. 混合项目按目标文件归属确定保护范围。运行中的工具下一次调用重读磁盘，发生资产更新的旧会话不能继续报告有效。

### 异常与边界

#### EX-14.401：第二端不可写

首端即使已经替换，也要恢复全部本次写入并报告失败目标，原模块状态保留。

#### EX-14.402：重复上线

已上线且托管文件相同的项目不重复添加处理器。没有选择新端时保持原逻辑。

### 追溯

AC-AP-03、AC-AP-05，UT-S14-29、ST-S14-29、ST-S14-30。对应功能规格 §2.132 与 `core-S14-test-cases.md`。
