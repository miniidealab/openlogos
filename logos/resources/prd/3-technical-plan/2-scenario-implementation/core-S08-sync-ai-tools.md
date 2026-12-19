
# S08: 同步 AI 工具资产与资源索引 — 时序图

```mermaid
sequenceDiagram
    participant U as User
    participant C as OpenLogos CLI

    U->>C: Step 1: openlogos sync
    C->>C: Step 2: 读取 logos.config.json 与 logos-project.yaml
    C->>C: Step 3: 同步项目名与 lifecycle
    C->>C: Step 4: 补全 scenarios[].module
    C->>C: Step 5: 扫描并补录 resource_index
    C->>C: Step 6: 检查 verify 预跑配置
    C->>C: Step 7: 合并刷新 AGENTS.md、CLAUDE.md 托管片段
    C->>C: Step 8: 同步插件资产
    C-->>U: Step 9: 输出同步结果
```

## 步骤说明
1. **用户**执行 `openlogos sync`。
2. **CLI** 加载配置与索引。
3. **CLI** 修正项目元数据。
4. **CLI** 补全场景模块字段。
5. **CLI** 补录资源索引。
6. **CLI** 检查 `verify.pre_run_command`、`verify.regression_command`、`verify.incremental_command` 是否至少存在一个。若缺失，按测试栈推断并补齐；无法推断时输出 TODO。
7. **CLI** 刷新 `AGENTS.md` / `CLAUDE.md` 时复用统一 managed block 合并逻辑，仅替换 OpenLogos 托管片段，保留托管片段外用户自定义内容；无 marker 旧文件保留原文并追加托管片段。
8. **CLI** 扫描目标宿主的项目专属 Skill 与插件资产。Codex 包括 `.agents/skills/*`、`.agents/plugins/*` 与历史 `.codex-plugin/`；Claude Code 包括 `.claude/skills/*` 与项目独立插件。
9. **CLI** 只同步 OpenLogos 官方插件资产。Codex 中刷新 repo marketplace 的 `openlogos` 插件条目、OpenLogos skills 和 SessionStart hook；Claude Code 中刷新 OpenLogos 官方插件和 guard；项目专属 skill、项目插件条目和未知归属资产原样保留。
10. **CLI** 汇总输出，同步结果中应包含兼容迁移说明和命名空间诊断，便于用户发现项目 skill 是否仍处于项目命名空间。
11. **CLI** 全部同步步骤成功完成后，写入版本戳文件 `logos/.openlogos-sync.json`（`cliVersion` + `syncedAt`，幂等覆盖）；任何失败退出路径（配置缺失、baseline 提交进行中）都不写、不刷新该文件。详见「版本戳落盘（.openlogos-sync.json）」章节。

## 版本戳落盘（.openlogos-sync.json）

`openlogos sync` 成功完成后，在项目本地落盘最近一次成功 sync 使用的 CLI 版本，供人或 AI 与全局安装版本（`openlogos --version`）对比，判断本地是否需要再次 sync。

**文件路径**：`logos/.openlogos-sync.json`

**文件内容**：

```json
{
  "cliVersion": "<当前 CLI VERSION，即 cli/package.json 的 version>",
  "syncedAt": "<ISO 8601 时间戳>"
}
```

**行为约束**：

1. **只在成功路径写入**：写入时机位于 sync 全部同步步骤正常执行完毕之后（即 `withRecoveredReadLocks` 回调成功返回、未因 `baseline_commit_in_progress` 退出）。sync 因 `logos.config.json` 缺失或 baseline 提交进行中而失败退出时，不写、不刷新该文件——避免失败的 sync 刷新版本戳造成「看似已同步」的假象。
2. **幂等覆盖**：每次成功 sync 整体覆盖写入（非追加），文件始终反映最近一次成功 sync 的版本与时间。
3. **私有会话态定位**：与 `logos/.session-capabilities.json` 同款做法——项目本地私有文件，约定 gitignore，CLI 不强制改写用户 `.gitignore`。
4. **消费边界**：本文件只是事实源；`status` / `next` 等命令的「CLI 已升级，建议重新 sync」对比提示不属于本场景范围。

## AI 工具 Skill 命名空间同步补充时序
```mermaid
sequenceDiagram
    participant U as User
    participant C as OpenLogos CLI

    U->>C: Step 1: openlogos sync
    C->>C: Step 2: 读取 logos.config.json 与 logos-project.yaml
    C->>C: Step 3: 同步项目名与 lifecycle
    C->>C: Step 4: 补全 scenarios[].module
    C->>C: Step 5: 扫描并补录 resource_index
    C->>C: Step 6: 检查 verify 预跑配置
    C->>C: Step 7: 合并刷新 AGENTS.md、CLAUDE.md 托管片段
    C->>C: Step 8: 扫描项目专属 Skill 与插件资产
    C->>C: Step 9: 只刷新 OpenLogos 官方插件资产
    C-->>U: Step 10: 输出同步结果、兼容迁移结果与命名空间诊断
```

## 异常用例
### EX-2.1: 配置缺失
- **触发条件**：目录未初始化。
- **期望响应**：输出错误并退出。
- **副作用**：不写、不刷新 `logos/.openlogos-sync.json` 版本戳。

### EX-6.1: 缺少 verify 预跑配置且无法推断
- **触发条件**：旧项目没有任何 verify 预跑命令，且 CLI 无法从项目清单推断测试命令。
- **期望响应**：sync 不失败，但输出明确诊断和配置建议。
- **副作用**：不写入不可执行的默认命令。

### EX-7.1: AI 指令文件 marker 不完整
- **触发条件**：已有 `AGENTS.md` / `CLAUDE.md` 中只存在 `OPENLOGOS:BEGIN` 或只存在 `OPENLOGOS:END`。
- **期望响应**：sync 失败并提示修复指令文件托管片段边界。
- **副作用**：不得覆盖用户指令文件。

### EX-8.1: 历史 Codex `.agents/skills` 中混有项目专属 Skill
- **触发条件**：已初始化项目存在 `.agents/skills/prd-writer/SKILL.md` 和 `.agents/skills/release-guard/SKILL.md`，其中 `release-guard` 不是 OpenLogos 官方技能。
- **期望响应**：sync 可刷新或迁移 OpenLogos 官方技能；`release-guard` 被保留为项目资产，不进入 `openlogos` 插件命名空间；输出诊断提示用户可创建项目插件命名空间。
- **副作用**：不得删除、重命名或改写项目专属 Skill。

### EX-9.1: repo marketplace 中存在项目插件条目
- **触发条件**：`.agents/plugins/marketplace.json` 已包含 `openlogos` 之外的项目插件条目。
- **期望响应**：sync 只更新 `openlogos` 条目和 OpenLogos 托管文件；项目插件条目保持顺序和内容不变。
- **副作用**：不得把项目插件下的技能复制到 OpenLogos 插件。

### EX-9.2: Claude Code `.claude/skills` 中存在项目技能
- **触发条件**：已初始化项目存在 `.claude/skills/release-guard/SKILL.md`。
- **期望响应**：sync 刷新 OpenLogos 官方 Claude 插件与 `CLAUDE.md` managed block，但 `.claude/skills/release-guard/SKILL.md` 原样保留，并在说明中标记为项目专属技能。
- **副作用**：不得把 `release-guard` 复制到 OpenLogos 插件 `plugin/skills`。

### EX-11.1: 同步失败时不写版本戳
- **触发条件**：sync 因 `baseline_commit_in_progress`（模块基线提交进行中、锁被占用且无法恢复）非零退出，或因配置缺失（EX-2.1）提前退出。
- **期望响应**：正常输出既有错误信息；`logos/.openlogos-sync.json` 不被创建；已存在的版本戳文件内容保持原样（仍反映上一次成功 sync）。
- **副作用**：零写副作用——失败路径不得刷新 `cliVersion` / `syncedAt`。

## S08 ZCode 托管资产幂等同步时序

### 场景目标

在不改变用户 ZCode 配置和项目自有插件资产的前提下，`openlogos sync` 通过 Registry 幂等刷新 OpenLogos ZCode 插件、根指令和当前 lifecycle 变体，并且只在所有同步事务成功后刷新版本戳。

### 参与者

- **用户**：触发同步并查看保留/刷新结果。
- **OpenLogos CLI**：持有同步总事务和版本戳写入时机。
- **Adapter Registry**：从历史或当前配置解析 Adapter 集合。
- **ZCode Adapter**：计算当前模板与目标的差异。
- **Managed Asset Transaction**：原子写入托管资产并保护未知 owner。

### 前置条件

- 项目已有合法 `logos.config.json` 与 `logos-project.yaml`。
- baseline seed commit journal 已恢复或不存在。
- ZCode Adapter 可读取随包模板；既有项目可能含旧版 OpenLogos ZCode 资产或用户自有资产。

### 成功后置条件

- OpenLogos 拥有的 ZCode 资产与当前 CLI、locale 和 lifecycle 一致。
- 用户 `.zcode` 配置、非 OpenLogos 插件、托管 marker 外内容保持不变。
- `.openlogos-sync.json` 记录本次全部同步成功后的版本和时间。

### 时序图

```mermaid
sequenceDiagram
    actor U as 用户
    participant C as OpenLogos CLI
    participant R as Adapter Registry
    participant Z as ZCode Adapter
    participant T as Managed Asset Transaction
    participant V as Sync Version Stamp

    U->>C: Step 1: openlogos sync
    C->>C: Step 2: 取得模块读锁并恢复 seed journal
    C->>C: Step 3: 同步索引、verify 配置与 lifecycle 事实
    C->>R: Step 4: parse/expand(config.aiTool)
    R-->>C: Step 5: Adapter 列表
    C->>Z: Step 6: planAssets(current lifecycle)
    Z->>Z: Step 7: 区分 managed / user / legacy assets
    Z-->>T: Step 8: 差异计划与保留清单
    alt 所有 Adapter 事务成功
        T->>T: Step 9: 原子刷新并读回
        T-->>C: Step 10: updated/unchanged/preserved
        C->>V: Step 11: 写 cliVersion + syncedAt
        C-->>U: Step 12: 输出完整同步结果
    else ZCode 或其它 Adapter 失败
        T->>T: Step 9E: 回滚本事务
        T-->>C: Step 10E: blocked/error
        C-->>U: Step 11E: 非零退出；版本戳不变
    end
```

### 步骤说明

1. 用户在项目根执行 sync。
2. CLI 在读取资源前完成既有 seed journal 恢复门。
3. CLI 处理宿主无关同步工作，但尚不刷新最终版本戳。
4. 配置中的标量、数组、历史值或 all 统一交给 Registry。
5. Registry 返回去重且稳定的 Adapter 列表。
6. ZCode Adapter 根据 module lifecycle 选择 initial/launched 指令和插件资产。
7. Adapter 只把 manifest identity、managed marker 或已知哈希可证明的文件视为 OpenLogos owner；其余列入 preserved 或 blocked。
8. 事务计划包含精确目标、变更状态和冲突原因。
9. 全部预检通过后原子刷新，并确认 Hooks JSON、manifest 和 Markdown frontmatter 可解析。
10. 结果明确区分更新、未变化和用户保留项。
11. 只有全部 Adapter 都成功，CLI 才覆盖写同步版本戳。
12. 输出提醒 ZCode Hook 配置仅对新 session 生效。

### 异常与边界

#### EX-ZC-1：历史配置不含 zcode

- **触发条件**：旧项目 aiTool 为既有单值或数组。
- **期望响应**：按原配置同步，不擅自加入 ZCode；只有 `all` 使用新 Registry 展开后自动包含 ZCode。
- **副作用**：既有宿主行为保持兼容。

#### EX-ZC-2：用户修改 OpenLogos 托管文件

- **触发条件**：目标有 OpenLogos identity，但托管边界外出现用户文件。
- **期望响应**：只刷新声明资产；未知文件 preserved 并逐项报告。
- **副作用**：不得用目录镜像删除用户文件。

#### EX-ZC-3：同步中途失败

- **触发条件**：暂存、rename、权限或读回校验失败。
- **期望响应**：回滚该事务并使 sync 整体失败。
- **副作用**：原版本戳不变；不得打印“Sync complete”。

### 追溯

- 需求：S08 同步验收、ZCode 资产与协议要求。
- 架构：28.3 资产规划与原子部署、28.6 状态读取与缓存边界。
- 测试：UT-S08-15～UT-S08-20、ST-S08-16～ST-S08-18。

## S08 Qoder 托管资产幂等同步时序

### 场景目标

`openlogos sync` 经 Registry 幂等刷新 OpenLogos Qoder 插件、根指令和 lifecycle 变体，保留 Qoder 用户 settings、其它插件与未知文件，并在全部 Adapter 成功后才更新同步版本戳。

### 参与者

- **用户**：触发同步并查看刷新/保留结果。
- **OpenLogos CLI**：持有同步总事务与版本戳。
- **Adapter Registry**：解析历史/当前配置。
- **Qoder Adapter**：计算托管资产差异。
- **Managed Asset Transaction**：原子刷新或回滚。

### 前置条件

- 项目配置、资源索引与 lifecycle 可解析，seed journal 已恢复或不存在。
- 随包 Qoder 模板可读；目标可能混合旧托管资产和用户资产。

### 成功后置条件

- Qoder 托管资产与 CLI 版本、locale、lifecycle 一致。
- 用户 settings、其它插件、未知文件和 marker 外内容哈希不变。
- 同步版本戳只记录完整成功结果。

### 时序图

```mermaid
sequenceDiagram
    actor U as 用户
    participant C as OpenLogos CLI
    participant R as Adapter Registry
    participant Q as Qoder Adapter
    participant T as Managed Asset Transaction
    participant V as Sync Version Stamp
    U->>C: Step 1: openlogos sync
    C->>C: Step 2: 恢复 seed journal 并读取当前事实
    C->>R: Step 3: parse/expand(config.aiTool)
    R-->>C: Step 4: 稳定 Adapter 列表
    C->>Q: Step 5: planAssets(current lifecycle)
    Q-->>T: Step 6: managed 差异 + preserved 清单
    alt 全部 Adapter 成功
        T->>T: Step 7: 暂存、原子替换、读回
        T-->>C: Step 8: updated/unchanged/preserved
        C->>V: Step 9: 写版本与 syncedAt
        C-->>U: Step 10: 完整结果与新 session 提示
    else 任一失败
        T->>T: Step 7E: 回滚
        T-->>C: Step 8E: blocked/error
        C-->>U: Step 9E: 非零退出；版本戳不变
    end
```

### 步骤说明

1. 用户从项目根触发 sync。
2. CLI 在读取 effective view 前通过 seed journal 恢复门。
3. 配置标量、数组、历史值与 all 统一交给 Registry。
4. 历史配置未选 Qoder 时不擅自加入；all 新展开包含 Qoder。
5. Qoder Adapter 选择当前 initial/launched 模板。
6. 仅 manifest identity、managed marker 或已知哈希可证明的文件进入更新计划，未知目标 preserved/blocked。
7. 校验 manifest/hooks/frontmatter 后原子替换，失败恢复备份。
8. 结果明确区分托管更新、未变化和用户保留项。
9. 只有所有 Adapter 成功才写同步版本戳。
10. 成功提示创建新 Qoder CLI session 获取插件/Hook 快照。

### 异常与边界

#### EX-QD-S08-1：历史配置未选择 Qoder
- **触发条件**：aiTool 为既有单值/数组且无 qoder。
- **期望响应**：只同步原宿主；all 才按新 Registry 包含 Qoder。
- **副作用**：历史行为零漂移。

#### EX-QD-S08-2：托管目录混入用户文件
- **触发条件**：插件中存在未声明文件或不同 owner 组件。
- **期望响应**：用户文件 preserved，冲突目标 blocked，不做目录镜像删除。
- **副作用**：用户哈希不变。

#### EX-QD-S08-3：提交/读回失败
- **触发条件**：rename、权限、内容或读回校验失败。
- **期望响应**：回滚总事务并非零退出。
- **副作用**：版本戳保持旧值，不输出 Sync complete。

### 追溯

- 需求：S08 Qoder 同步验收。
- 架构：29.5 状态读取与路径安全、29.6 资产事务与提交顺序。
- 测试：UT-S08-21～UT-S08-26、ST-S08-19～ST-S08-21。

## S08 WorkBuddy 托管插件幂等同步时序

### 场景目标

`sync` 依据 Registry 刷新当前 lifecycle 的 WorkBuddy 托管资产，只在所有 Adapter 成功后更新同步版本戳。

### 前置与后置条件

- 前置：项目已初始化，配置可能为历史单值、数组或 `all`。
- 成功后置：托管资产收敛，用户 settings、插件、项目资产和原生记忆不变，版本戳最后更新。
- 失败后置：本次变更全部回滚，版本戳保持旧值。

### 主时序

```mermaid
sequenceDiagram
    actor U as 用户
    participant C as Sync Command
    participant R as Adapter Registry
    participant W as WorkBuddy Adapter
    participant T as Managed Asset Transaction
    participant V as Sync Version Stamp
    U->>C: openlogos sync
    C->>R: expand(config.aiTool)
    R-->>C: 稳定 Adapter 列表
    C->>W: planAssets(current lifecycle)
    W-->>T: managed 差异 + preserved 边界
    alt 全部 Adapter 成功
        T->>T: 暂存、原子替换、读回
        T-->>C: updated/unchanged/preserved
        C->>V: 最后写 version 与 syncedAt
        C-->>U: 完整结果与新 session 提示
    else 任一步失败
        T->>T: 回滚
        T-->>C: blocked/error
        C-->>U: 非零退出；版本戳不变
    end
```

### 步骤与不变量

1. 历史配置未选 WorkBuddy 时不得自动加入；只有 `all` 按新 Registry 稳定包含它。
2. Adapter 仅更新 identity、managed marker 或已知清单可证明属于 OpenLogos 的资产；未知文件 preserved 或冲突 blocked。
3. 原生记忆不进入扫描内容、差异或备份，只比较不透明边界证据以确认未被触碰。
4. 任一 Adapter 暂存、替换或读回失败，恢复本次事务全部备份。
5. 全部成功后才写 `.openlogos-sync.json`；重复同步输出 `unchanged` 并保持内容哈希稳定。

### 异常

- `EX-WB-S08-1`：历史配置无 WorkBuddy 时只同步原宿主。
- `EX-WB-S08-2`：托管目录混入用户文件时禁止目录镜像删除。
- `EX-WB-S08-3`：rename、权限或读回失败时回滚且版本戳不变。

### 追溯

- 需求：S08 WorkBuddy 同步验收。
- 架构：30.2 资产模型、30.4 生命周期与事务顺序。
- 测试：UT-S08-27～UT-S08-32、ST-S08-22～ST-S08-24。

## TRAE non-deployable 同步负向时序

### 目标

S08 不因客户端发现或工作区已有 `.trae/**` 自动增加 TRAE Adapter。`all` 只同步既有七宿主；手工配置中的 `trae` 必须在总事务开始前失败，且不刷新同步版本戳。

### `all` 同步时序

```mermaid
sequenceDiagram
    actor U as 用户
    participant C as SyncCommand
    participant R as AiToolAdapterRegistry
    participant P as ManagedAssetTransaction
    participant S as SyncVersionStamp
    U->>C: sync（配置为 all）
    C->>R: resolve(all)
    R-->>C: 七个 deployable Adapter（无 trae）
    C->>P: 规划、预检、提交七宿主资产
    P-->>C: 全部成功并读回
    C->>S: 最后提交版本戳
    C-->>U: Sync complete；TRAE 用户资产未触达
```

### 非法配置失败时序

```mermaid
sequenceDiagram
    actor U as 用户
    participant C as SyncCommand
    participant R as AiToolAdapterRegistry
    participant P as ManagedAssetTransaction
    participant S as SyncVersionStamp
    U->>C: sync（配置含 trae）
    C->>R: resolve(configured tools)
    R-->>C: UnsupportedAiTool(trae)
    C-->>U: fail loud；不输出 Sync complete
    Note over C,P: 不开始暂存、替换或回滚事务
    Note over C,S: 版本戳保持旧值
```

### 不变量

- `.trae/` Rules、Skills、Agents、Hooks、MCP、settings、账号、记忆和未知文件不进入扫描、计划、暂存、备份、删除或回滚集合。
- 不因探测到 TRAE 国际版/CN 安装或登录状态而改变 Registry。
- 既有七宿主的目标顺序、内容哈希、结果分类、原子提交和版本戳语义保持不变。

## TRAE 候选 tarball 安装态同步负向时序

### 目标与前置条件

使用 `local-isolated` prefix 中真实 `0.13.29` CLI 验证 S08：`all` 同步仍只处理既有七宿主；配置显式包含 `trae` 时在总事务前失败；合成 `.trae/**` 与用户边界哈希始终不变。客户端安装/登录事实不得影响 Registry。

### `all` 同步与用户边界

```mermaid
sequenceDiagram
    actor X as LocalNegativeRunner
    participant C as InstalledSyncCommand
    participant R as AiToolAdapterRegistry
    participant P as ManagedAssetTransaction
    participant S as SyncVersionStamp
    participant A as BoundaryAudit
    X->>A: 记录七宿主资产与 TRAE fixture 前态
    X->>C: sync（配置为 all）
    C->>R: resolve(all)
    R-->>C: 稳定七宿主（无 trae）
    C->>P: 规划、预检、提交七宿主资产
    P-->>C: 全部成功并读回
    C->>S: 最后提交版本戳
    C-->>X: Sync complete + 逐宿主结果
    X->>A: 比较目标树、TRAE fixture 与版本戳
    A-->>X: 七宿主可审计；TRAE 边界不变
```

### 严格配置失败

```mermaid
sequenceDiagram
    actor X as LocalNegativeRunner
    participant C as InstalledSyncCommand
    participant R as AiToolAdapterRegistry
    participant P as ManagedAssetTransaction
    participant S as SyncVersionStamp
    X->>C: sync（配置含 trae）
    C->>R: resolve(configured tools)
    R-->>C: UnsupportedAiTool(trae)
    C-->>X: 非零退出；不输出 Sync complete
    Note over C,P: 不规划、不暂存、不提交任何宿主资产
    Note over C,S: 版本戳不创建或保持旧值
```

### 边界与失败模型

- `.trae/rules`、`.trae/skills`、Agents、Hooks、MCP、settings、账号占位、`enabled_folders`、不透明记忆和未知文件不进入扫描、计划、暂存、备份、删除或回滚集合。
- runner 只使用合成 fixture 并比较路径清单、大小和 SHA-256；不读取记忆正文，不启动 TRAE，不修改信任状态。
- `all` 出现 TRAE、七宿主顺序漂移、严格配置被静默忽略、部分宿主先提交、版本戳变化或任一用户边界哈希变化时失败。
- 候选 CLI 入口不在隔离 prefix、版本不是 `0.13.29` 或命令引用仓库源码时，在调用 sync 前失败。
- reporter 记录真实命令、脱敏配置摘要、逐宿主结果、版本戳与哈希证据；失败不得写 pass。

### 追溯

- 单元测试：UT-S08-37。
- 场景测试：ST-S08-27。
- Smoke：SMOKE-core-127、SMOKE-core-128。

### 主时序

```mermaid
sequenceDiagram
    participant U as 用户
    participant S as sync 命令
    participant M as AssetManifest
    participant P as 项目托管资产

    U->>S: Step 1: 执行 openlogos sync
    S->>M: Step 2: 读取随包合同版本与资产 hash
    S->>P: Step 3: 事务更新 OpenLogos 托管资产
    P-->>S: Step 4: 返回写后文件 hash
    S->>S: Step 5: 对账 package manifest 与项目资产
    S-->>U: Step 6: 写 sync stamp 并提示重开 session
```

### 步骤说明

1. **用户**显式运行 sync；status/next 不隐式触发。
2. **sync**读取候选包内 `openlogos/asset-manifest@1`。
3. **sync**只更新 OpenLogos owner 的 Skill、模板和插件资产，用户/项目自有资产保持不变。
4. **项目托管资产层**返回真实写后 hash。
5. **sync**验证 Skill、模板、插件副本、合同版本全部一致。
6. **sync**写入 `cliVersion/syncedAt/planContractVersion/managedAssetsHash`，提示重开 Agent session。

### 异常与边界

#### EX-2.1：manifest 缺失或 hash 非法
- **触发条件**：随包 manifest 缺字段、未知 schema 或 hash 不匹配。
- **期望响应**：sync 在提交前失败，输出资产路径与期望/实际 hash。
- **副作用**：项目托管资产与 stamp 保持旧集合。

#### EX-5.1：写后对账失败
- **触发条件**：生成插件、Skill 或模板字节不等于 manifest。
- **期望响应**：事务回滚，不留下部分新资产。
- **副作用**：用户资产始终不变。

### 追溯

- 需求：托管资产可核验与过期诊断。
- 测试：UT-S08-38～UT-S08-42、ST-S08-28～ST-S08-29、SMOKE-core-138～SMOKE-core-139。

## S08 resource_index 结构化补录时序

### 场景目标

细化主时序 Step 5「扫描并补录 resource_index」的内部时序与后置判据。该步骤写的是项目正式文档 `logos-project.yaml`，此前按 `conventions:` 行做文本拼接，在 `init` 模板产出的 `resource_index: []` 上必然写出非法 YAML，且损坏后不自我暴露。本节把该步骤定死为 AST 写入，并规定「产物可解析」这一后置判据。

### 参与者与前置条件

| 别名 | 组件 | 说明 |
|------|------|------|
| C | OpenLogos CLI | `openlogos sync` 主流程 |
| IDX | 资源索引补录器 | 扫描候选文件、推断 desc、结构化写回 |
| DOC | `logos-project.yaml` | 项目正式文档，权威状态为其字节与 YAML 文档树 |

前置：`logos.config.json` 与 `logos-project.yaml` 均存在且当前可解析。`DOC` 的 `resource_index` 键处于三种既有形态之一——空 flow sequence、空 block、键缺失。

### 主时序

```mermaid
sequenceDiagram
    participant C as OpenLogos CLI
    participant IDX as 资源索引补录器
    participant DOC as logos-project.yaml

    C->>IDX: Step 5.1: 进入补录步骤
    IDX->>DOC: Step 5.2: 读取字节并 parseDocument() 得文档树
    IDX->>IDX: Step 5.3: 从文档树读出已收录 path 集合
    IDX->>IDX: Step 5.4: 扫描候选文件并推断 desc，得未收录条目
    alt 无未收录条目
        IDX-->>C: Step 5.5a: no-op，DOC 字节不变
    else 存在未收录条目
        IDX->>IDX: Step 5.5b: 定位或创建 resource_index 节点（归一三种形态）
        IDX->>IDX: Step 5.6: 追加条目，保留注释与既有键序
        IDX->>IDX: Step 5.7: 序列化并重新解析自检
        alt 自检失败
            IDX-->>C: Step 5.8a: 不写盘，DOC 字节不变，报错
        else 自检通过
            IDX->>DOC: Step 5.8b: 写回
            IDX-->>C: Step 5.9: 返回新增与跳过计数
        end
    end
```

### 步骤说明

1. **补录器**读取 `logos-project.yaml` 字节并解析为 YAML 文档树。禁止在本步骤之后出现任何按正则或行锚定位插入点的分支。
2. **补录器**从文档树而非正则读出已收录 `path` 集合，据此判定幂等。
3. **补录器**扫描候选目录并按既有规则推断 desc；无匹配规则的文件计入 skipped，扫描范围与推断规则本次不变。
4. **补录器**定位 `resource_index` 节点。三种既有形态归一到同一承载条目的序列：空 flow sequence 转为 block sequence，空 block 直接承载，键缺失则创建该键且不影响其它顶层键位置。
5. **补录器**追加条目后序列化，并对序列化结果重新解析做自检；自检失败不写盘，目标文件字节保持原样。

### 不变量

- **后置判据是可解析性**：写回后的 `logos-project.yaml` 必须能被 CLI 捆绑的解析器无异常解析。以字符串包含为断言不足以覆盖本步骤。
- **守恒**：既有 `resource_index` 条目、其它顶层键与注释逐项保留。
- **幂等**：已收录路径不重复追加；重复执行不产生键序或注释漂移。
- **原子**：写回失败不留半成品。
- **形态无关**：补录器不对 `resource_index` 的当前形态做假设；同一权威的其它写者（合并事务元数据写入、决策计数器写入）同样不得假定其只以空 block 出现。

### 异常

| 编号 | 触发条件 | 处理 |
|---|---|---|
| EX-S08-IDX-1 | 读取阶段 `logos-project.yaml` 已不可解析 | 不进入补录，按降级路径处理并让告警在人类可读通道可见（见 S11 降级告警出口）；不代用户改写文件 |
| EX-S08-IDX-2 | 序列化自检失败 | 不写盘，目标文件字节不变，报错退出 |
| EX-S08-IDX-3 | 候选文件无匹配 desc 规则 | 计入 skipped，不写入占位条目 |

### 追溯

- 需求：AC-YAMLW-01～03、AC-YAMLW-05。
- 功能规格：§2.47.2、§2.47.3。
- 架构：§三十八.1、§三十八.3。
- 测试：UT-S08-43～UT-S08-46、ST-S08-30～ST-S08-31；安装态 SMOKE-core-169。

## S08 候选集合排除与描述推断锚定时序

### 场景目标

细化 Step 5「扫描并补录 resource_index」中**候选集合构成**与**描述推断**两个子步骤。前次变更已把该步骤的写回定死为 AST 写入并规定「产物可解析」的后置判据；本节补齐它的输入端——扫哪些文件、每个文件该被描述成什么。

### 参与者与前置条件

| 别名 | 组件 | 说明 |
|------|------|------|
| IDX | 资源索引补录器 | 扫描候选、推断 desc、结构化写回 |
| FS | 项目磁盘 | `logos/resources/*`、`spec/`、`skills/` |
| RULES | 描述推断规则表 | 路径 → 文档语义，判据从项目根锚定 |
| KIND | baseline-seed kind 集合 | 棕地 seed 的必需/可选产出物定义 |

前置：`logos-project.yaml` 当前可解析（不可解析时按既有降级路径处理，不进入补录）。

### 主时序

```mermaid
sequenceDiagram
    participant IDX as 资源索引补录器
    participant FS as 项目磁盘
    participant RULES as 描述推断规则表

    IDX->>FS: Step 5.4a: 扫描各规格根目录
    alt 扫描 logos/resources/verify/
        IDX->>FS: Step 5.4b: 只取顶层文件（报告）
        IDX->>IDX: Step 5.4c: 排除全部子目录（事务工作区/证据包/部署制品）
    else 其余扫描根
        IDX->>FS: Step 5.4d: 递归取全部文件（行为不变）
    end
    loop 每个候选路径
        IDX->>RULES: Step 5.4e: 按从项目根锚定的判据求描述
        alt 命中规则
            IDX->>IDX: Step 5.4f: 记为待补录条目
        else 无匹配
            IDX->>IDX: Step 5.4g: 计入 skipped，不收录
        end
    end
    IDX->>IDX: Step 5.5→5.9: 结构化写回（既有流程不变）
```

### 步骤说明

1. **补录器**扫描各规格根目录。`logos/resources/verify/` 按「顶层是报告、子目录是产物」分层：只取顶层文件，子目录一律不进候选集合。其余扫描根的递归行为逐字不变。
2. 该排除与 `logos/spec/baseline-closure.md` 一致——该规范已禁止 baseline-seed staging 进入 effective view，而 `resource_index` 正是一种 effective view。
3. **补录器**对每个候选路径求描述。判据从项目根锚定：嵌套了权威路径的路径（事务工作区、归档、备份、临时拷贝）一律不命中权威规则。
4. 场景实现目录的推断分两支：`SXX-` 文档沿用既有场景时序图描述；非 `SXX-` 文档走按目录的兜底规则，覆盖该目录下全部合法 kind（含 `scenario-candidates`）。
5. 无匹配规则的路径计入 skipped、不收录——该既有语义不变。因此**描述规则的覆盖面就是索引的收录面**：规则漏了什么，索引就永久缺什么。

### 不变量

- **输入边界**：事务内部工作区、证据包与部署制品不进入候选集合；`verify/` 顶层报告仍正常收录。
- **判据锚定**：路径判据从项目根起，禁止子串命中；副本不得获得与权威逐字相同的描述。
- **kind 对齐**：baseline-seed 每个 kind 的规范产出路径都能推断出非空描述，该对齐由测试锚定。
- **兜底按目录**：场景实现目录的非 `SXX-` 兜底覆盖全部合法 kind，不为单个文件名开洞。
- **既有条目不改写**：本步骤只新增待补录条目，不删除、不重写任何既有 `resource_index` 条目。
- **零回归**：其余扫描根、`SXX-` 文档描述、幂等与守恒语义逐字不变。

### 异常与边界

| 编号 | 触发条件 | 处理 |
|---|---|---|
| EX-S08-IDX-4 | 候选路径位于 `verify/` 子目录 | 不进入候选集合；不计入 skipped 统计（它从一开始就不是候选） |
| EX-S08-IDX-5 | 路径嵌套了权威路径（如 seed 快照） | 判据不命中；若该路径仍在候选集合内则计入 skipped，绝不套用权威描述 |
| EX-S08-IDX-6 | 场景实现目录下的非 `SXX-` 文档 | 命中兜底规则，得到场景实现语义的描述；不得被判为验收报告 |

### 追溯

- 需求：AC-RIDX-01～06。
- 功能规格：§2.49.2～§2.49.5。
- 架构：§四十.1～§四十.3。
- 测试：UT-S08-47～UT-S08-50、ST-S08-32～ST-S08-33；安装态 SMOKE-core-171。

## S08 Cursor 资产幂等同步与托管 .mdc 迁移时序

### 场景目标

`sync` 经 Adapter Registry 幂等刷新 Cursor 托管资产（Skills、subagent、hooks 托管条目），完成托管 `.mdc` → Skills 迁移清理，并保留用户自有 rules、skills、hooks 条目与未知文件。

### 前置与后置条件

- 前置：项目已初始化且 `aiTool` 含 `cursor`（或历史 cursor 项目首次升级到本版本）。
- 成功后置：托管资产与随包模板一致，托管 `.mdc` 已清理，用户资产字节不变，`.openlogos-sync.json` 版本戳刷新。
- 失败后置：资产回滚、hooks.json 回退、`.mdc` 保留，版本戳不变。

### 主时序

```mermaid
sequenceDiagram
    actor U as 用户
    participant C as OpenLogos CLI
    participant R as Adapter Registry
    participant A as Cursor Adapter
    participant T as Managed Asset Transaction
    participant H as hooks.json 合并写入器
    U->>C: openlogos sync
    C->>R: resolveConfiguredAiTools
    R-->>C: 含 cursor 的稳定列表
    C->>A: planAssets(sync)
    A-->>T: Skills / subagent 刷新计划
    A-->>H: hooks 托管条目刷新
    A-->>A: 派生托管 .mdc 清理清单（Skill 名单 + openlogos-policy.mdc）
    T->>T: 暂存 → 校验 → 原子替换 → 读回
    H->>H: 仅增改托管条目，用户条目字节不变
    A->>A: 清理托管 .mdc（用户 rules 保留）
    alt 全部 Adapter 成功
        C->>C: 刷新 .openlogos-sync.json
        C-->>U: updated/unchanged 汇总 + 迁移清理清单 + preserved 明细
    else 任一失败
        T->>T: 回滚；hooks 回退；.mdc 不删除
        C-->>U: 失败宿主、精确目标、版本戳未提交
    end
```

### 步骤与不变量

1. 同步顺序固定：Skills/subagent 事务 → hooks 合并 → `.mdc` 清理；清理是迁移完成点，失败路径绝不提前删除 `.mdc`。
2. 清理清单由 OpenLogos Skill 名单静态派生，逐文件精确匹配；用户自有 `.cursor/rules/` 文件（名字不在托管名单）一律保留并计入 preserved。
3. 重复 `sync` 幂等：第二次执行 Skills/hooks 零 diff、清理清单为空、输出以 `unchanged` 收敛。
4. 只有全部 Adapter 成功后才刷新版本戳；其余宿主的行为与输出不受 cursor 刷新影响。
5. 旧配置兼容：`aiTool` 标量 `"cursor"`、数组与 `all` 展开都进入同一计划路径。

### 异常

- `EX-CU-S08-1`：hooks.json 解析失败 → 本宿主失败，零写入，`.mdc` 保留，版本戳不变。
- `EX-CU-S08-2`：Skills 事务读回不一致 → 回滚并报告精确路径。
- `EX-CU-S08-3`：清理清单中某 `.mdc` 已被用户改名/删除 → 跳过该项并如实报告，不视为失败。

### 追溯

- 需求：S08 Cursor 同步验收（Cursor 资产、迁移与 Hook 要求 3/4）。
- 架构：46.3 hooks.json 合并写入、46.5 生命周期与事务顺序。
- 测试：UT-S08-51～UT-S08-58、ST-S08-34～ST-S08-36。

## S08 sync 托管 guard 资产补齐时序

### 场景目标

`openlogos sync` 的托管资产面纳入 Claude guard 资产（guard-check bin + PreToolUse hook 注册），使 guard 功能上线前 init 的存量项目升级 CLI 后一次 sync 即补齐硬闸；重复 sync 幂等。兑现 `spec/directory-convention.md` 既有「init / sync 自动部署」承诺。

### 参与者

- **用户**：升级全局 CLI 后运行 `openlogos sync`。
- **OpenLogos CLI（sync）**：托管资产比对与刷新。
- **asset-manifest**：guard-check 条目的版本化哈希登记（与 skills/AGENTS.md 同一机制）。
- **`.claude/openlogos/bin/` 与 `.claude/settings.json`**：部署目标。

### 前置条件

项目为 Claude Code 适配；存量项目可能完全没有 guard-check 与 PreToolUse 段。

### 成功后置条件

guard-check 落盘且哈希与随包资产一致；PreToolUse hook 以 `$CLAUDE_PROJECT_DIR` 形态注册；旧相对路径条目被迁移；重复 sync 零变化。

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户
    participant C as OpenLogos CLI（sync）
    participant M as asset-manifest
    participant B as .claude/openlogos/bin/
    participant S as .claude/settings.json
    U->>C: Step 1: openlogos sync
    C->>M: Step 2: 读取 guard-check 托管条目（版本化哈希）
    C->>B: Step 3: 缺失或哈希漂移 → 落盘/刷新 guard-check
    C->>S: Step 4: 按幂等迁移语义补齐/升级 PreToolUse 注册
    C-->>U: Step 5: 存量项目硬闸补齐；重复 sync 幂等
```

### 步骤说明

1. **用户** 在任意 OpenLogos Claude 项目运行 sync。
2. **CLI** 从 asset-manifest 读取 guard-check 托管条目，与磁盘比对哈希。
3. **CLI** 缺失/漂移时以随包字节落盘刷新（不覆盖非托管文件）。
4. **CLI** 复用 init 的 `mergeClaudePreToolUseGuard` 幂等迁移语义（新旧 command 双写法匹配）补齐 hook 注册。
5. 存量项目自此获得硬闸；已就绪项目 sync 后零变化。

### 异常与边界

#### EX-51.1：非 Claude 宿主项目
- **触发条件**：项目未选择 claude-code 适配。
- **期望响应**：guard 资产不部署、settings.json 不触碰（与既有托管资产宿主分流一致）。
- **副作用**：无。

#### EX-51.2：用户手改过 guard-check
- **触发条件**：磁盘 guard-check 哈希与 manifest 登记不一致。
- **期望响应**：按托管资产语义以随包版本刷新（托管文件不保留手改，与 skills 同规则）。
- **副作用**：手改丢失属托管契约既有语义，非本次新增。

#### EX-51.3：settings.json 只有 SessionStart 段（存量典型态）
- **触发条件**：guard 功能前 init 的项目。
- **期望响应**：补齐 PreToolUse 段与条目，SessionStart 条目同时升级为 `$CLAUDE_PROJECT_DIR` 形态。
- **副作用**：无。

### 追溯

- 需求：Claude guard hook 项目根定位与 sync 补齐需求「sync 资产面要求」。
- 测试：UT-S08-59～60、ST-S08-37。

## S08 sync 按封闭表迁移 Claude hook 时序

> 来源变更：fix-claude-hook-windows-powershell-fallback（决策 C01、C03、C04、C05）。规则权威见功能规格 §2.105.2、§2.105.4、§2.105.5。

### 场景目标

存量项目升级 CLI 后执行一次 `openlogos sync`：把 settings.json 中旧形态的事后检查托管条目（`node "$CLAUDE_PROJECT_DIR/…/guard-post-check.cjs" check` 及用户手工改成的已知 exec 写法）迁移为 `${CLAUDE_PROJECT_DIR}` 现行形态，每个托管事件一条；托管识别只认托管分组内与封闭表完全相同的条目，用户条目与其它宿主的条目字节保真，重复 sync 零 diff。Windows 上 Claude Code 可能找不到 Git Bash 时，sync 同样输出前提警告。

### 参与者

- **用户**：升级全局 CLI 后运行 `openlogos sync`。
- **OpenLogos CLI（sync）**：托管资产比对刷新、hook 合并、Git Bash 前提检查。
- **`.claude/settings.json`**：部署目标。

### 前置条件

项目为 Claude Code 适配；settings.json 可解析（不可解析时按既有规则零写入）。

### 成功后置条件

- PreToolUse、SessionStart、PostToolUse、PostToolUseFailure、Stop 各有且只有一条托管条目，命令为功能规格 §2.105.2 的现行形态。
- 封闭表之外的条目字节与相对顺序不变。
- 再次 sync，settings.json 零变化。

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户
    participant C as OpenLogos CLI（sync）
    participant S as .claude/settings.json
    U->>C: Step 1: openlogos sync
    C->>C: Step 2: 刷新托管 bin（既有行为）
    C->>S: Step 3: 读取 hooks
    alt settings.json 不可解析或顶层非对象
        C->>C: Step 3a: 按既有规则跳过 hook 合并，零写入
    else 可解析
        loop 每个托管事件
            C->>C: Step 4: 确定托管分组（PreToolUse 按现行 / 历史 matcher；SessionStart、Stop 为无 matcher 分组；PostToolUse / PostToolUseFailure 为含封闭表完整调用的分组）
            C->>C: Step 5: 在托管分组内找与封闭表某一行完全相同的 hook 对象
            C->>S: Step 6: 以最小文本编辑写回——托管条目改写为现行行（移除 args）；混合分组的托管条目移入标准分组；多条只留第一条位置；无托管条目则追加标准分组
        end
    end
    opt 平台为 win32
        C-->>U: Step 7: Git Bash 前提检查未命中 → stderr 输出前提警告
    end
    C-->>U: Step 8: 完成；重复 sync 零 diff
```

### 步骤说明

1. **用户** 在 Claude 适配项目运行 sync。
2. **CLI** 刷新托管 bin（既有行为，不新增托管资产）。
3. **CLI** 读取 settings.json。
4. **CLI** 逐事件确定托管分组（功能规格 §2.105.4 第 1 条）。PreToolUse 只认现行 `Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell` 与历史 `Edit|Write|Bash` 两种 matcher 的分组。
5. **CLI** 只认与封闭表某一行完全相同的 hook 对象：shell 字符串形式逐字比较 `command`；exec 形式逐个比较 `command` 与 `args` 元素，`args` 元素中的 `\` 视同 `/`；带其它字段（如 `timeout`）的条目不算托管条目。
6. **CLI** 迁移：整个 hook 对象替换为 `{ "type": "command", "command": <现行命令> }`；matcher 需要校正时，只含托管条目的分组就地校正，托管条目与用户条目同组的混合分组保留原 matcher 与用户条目，只把托管条目移入标准分组（功能规格 §2.105.4「matcher 校正与混合分组」）；同一事件多条托管条目只留第一条的位置；托管分组中没有托管条目时追加标准分组。
7. **CLI**（仅 win32）执行与 init 相同的 Git Bash 前提检查（功能规格 §2.105.5），未命中时只向 stderr 输出前提警告；stdout 的既有输出与退出码不变。
8. **CLI** 以对原文的最小文本编辑写回（功能规格 §2.105.4「写回方式」）：托管片段之外的字节不变，不把 settings.json 解析后整文件重新序列化。紧随其后的回复语言设置合并（`core-S08-sync.md`「S08 sync 合并 Claude Code 项目回复语言设置时序」）同样只插入或替换 `language` 片段；第二次 sync 零 diff。

### 异常与边界

#### EX-HB-S08-1：0.16.22 及以前的事后检查形态
- **触发条件**：PostToolUse / PostToolUseFailure 为 `node "$CLAUDE_PROJECT_DIR/.claude/openlogos/bin/guard-post-check.cjs" check`，Stop 附 `--stop`。
- **期望响应**：三条全部改写为 `${CLAUDE_PROJECT_DIR}` 现行形态，各一条；PreToolUse / SessionStart 不变。
- **副作用**：无。

#### EX-HB-S08-2：用户手工改成的已知 exec 写法
- **触发条件**：`{"type":"command","command":"node","args":["${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-post-check.cjs","check","--stop"]}`，或 `args` 中路径使用 `\`。
- **期望响应**：识别为托管条目，改写为现行字符串形态并移除 `args`；不另外追加，不出现两套 hook。
- **副作用**：手工写法被现行形态替代（属托管条目，不是用户条目）。

#### EX-HB-S08-3：未收录的手工写法
- **触发条件**：如 `{"type":"command","command":"bash","args":["C:/proj/.claude/openlogos/bin/guard-check"]}`，或带 `timeout` 字段的托管命令。
- **期望响应**：按用户条目原样保留；该事件的托管分组中没有托管条目时照常追加标准分组。
- **副作用**：可能与标准条目并存，由用户自行清理（封闭表不猜测未知写法）。

#### EX-HB-S08-4：用户分组里出现托管路径或托管命令
- **触发条件**：只匹配 `Edit` 的 PreToolUse 用户分组含 `node audit.cjs "${CLAUDE_PROJECT_DIR}/.claude/openlogos/bin/guard-check"`，或含与现行行逐字相同的 guard-check 命令。
- **期望响应**：用户分组原样保留；标准 PreToolUse 分组存在且唯一，覆盖 Write 等全部 matcher 工具。
- **副作用**：无。

#### EX-HB-S08-5：RunLogos 的 SessionStart launcher

- **触发条件**：SessionStart 含 `node ".claude/openlogos/bin/openlogos-phase-launcher.cjs"`。
- **期望响应**（fix-hook-skill-vitest-e2big）：该条目字节不变。
  - `.claude/openlogos/bin/openlogos-phase-launcher.cjs` 是存在的普通文件：它是宿主等价行，sync 不追加 OpenLogos 自己的标准分组；此前重复追加的现行行、历史行被收敛删除，SessionStart 只剩它这一条托管条目；再次 sync 零变化。
  - launcher 文件不存在：它是用户条目，OpenLogos 自己的 SessionStart 托管条目存在且唯一。
- **副作用**：无。

#### EX-HB-S08-6：旧版 CLI 再次追加旧形态
- **触发条件**：混合版本团队中旧版 CLI 执行过 sync，同一事件同时出现旧形态与现行形态托管条目。
- **期望响应**：收敛为一条现行形态，保留第一条的位置。
- **副作用**：无。

#### EX-HB-S08-8：托管条目与用户条目同组
- **触发条件**：PostToolUse 中只匹配 `Bash` 的分组依次含旧版事后检查命令与用户的 `node audit.cjs`。
- **期望响应**：原分组保留 matcher `Bash` 与 `audit.cjs`；事后检查命令移入标准分组并改为现行形态。迁移后 `Bash` 调用触发 `audit.cjs` 与事后检查各一次，PowerShell 调用只触发事后检查。
- **副作用**：无。

#### EX-HB-S08-9：用户条目使用紧凑格式或 Unicode 转义
- **触发条件**：中文项目的 settings.json 为紧凑格式，用户命令写作 `"echo \u0061udit"`，同一文件另有一条旧形态 Stop 托管条目，顶层没有 `language` 键。
- **期望响应**：同一次 sync 中，hook 合并只改写 Stop 托管条目所在区间，语言合并只在顶层末尾插入 `"language": "chinese"`；用户命令的原始文本（含 `\u0061`）与文件其余部分的格式逐字节不变。
- **副作用**：无。

#### EX-HB-S08-7：非 Claude 宿主项目
- **触发条件**：项目未选择 claude-code 适配。
- **期望响应**：不触碰 settings.json，不做 Git Bash 前提检查（既有宿主分流）。
- **副作用**：无。

### 追溯

- 需求：「Windows Git Bash 前提与 PowerShell 宿主需求」托管识别要求、Git Bash 前提要求、S08 验收条件。
- 功能规格：§2.105.2、§2.105.4、§2.105.5。
- 测试：UT-S08-84～89、ST-S08-44～45。

## 生成指令中的外部环境定义硬红线（external-env-definition）

> 来源变更：external-env-definition（功能规格 §2.130.3；决策 C02）。文案权威见 `spec/agents-md.md`「两档授权语义的『外部环境定义』硬红线条目（external-env-definition）」。本节只在 `init` / `sync` 生成的托管段硬红线列表末尾追加一条，其余生成逻辑不变。

### 场景目标

`openlogos init` / `sync` 生成的 AGENTS.md / CLAUDE.md 告诉 AI：外部环境定义只能由派发部署任务的执行机提供，AI 在任何模式下都不得设置或提供它，也不得借它改变部署目标或绕过门禁。

### 参与者

| 别名 | 组件 | 说明 |
|---|---|---|
| U | 用户 / RunLogos | 运行 `openlogos init` 或 `sync` |
| S | 指令生成 | 生成托管段（`cli/src/commands/init.ts`） |
| F | AGENTS.md / CLAUDE.md | 生成结果 |

### 前置条件

- 项目生命周期为 `launched` 或 `mixed`（`initial` 不生成两档授权语义段）。

### 成功后置条件

- 托管段「两档授权语义」的硬红线列表末尾、「等待人工验收」条目之后，含中文或英文的外部环境定义硬红线（按项目 locale）。
- 托管段其余文字与用户内容字节不变；重复 `sync` 零变化。

### 时序图

```mermaid
sequenceDiagram
    participant U as 用户
    participant S as 指令生成
    participant F as AGENTS.md / CLAUDE.md

    U->>S: Step 1: openlogos init / sync
    S->>S: Step 2: 按生命周期与 locale 组装两档授权语义段
    S->>S: Step 3: 在「等待人工验收」条目后追加外部环境定义硬红线
    S->>F: Step 4: 写入托管段，保留托管段外用户内容
    F-->>U: Step 5: 生成结果
```

### 步骤说明

1. **用户** 运行 `openlogos init` 或 `sync`。
2. **指令生成** 按生命周期与 locale 组装「两档授权语义」段；`initial` 不生成该段。
3. 在硬红线列表末尾、「等待人工验收」条目之后追加 `spec/agents-md.md` 规定的文案（zh / en 逐字）。
4. 写入托管段；托管段以外的用户内容字节保真。
5. 返回生成结果；再次 `sync` 时内容相同，零变化。

### 异常与边界

#### EX-52.1：`initial` 生命周期
- **触发条件**：项目生命周期为 `initial`。
- **期望响应**：不生成两档授权语义段，本条也不出现。
- **副作用**：无。

#### EX-52.2：既有托管段升级
- **触发条件**：已由旧版本生成托管段的项目执行新版本 `sync`。
- **期望响应**：只在硬红线列表末尾多出本条；其余托管文字与托管段外内容不变。
- **副作用**：AGENTS.md / CLAUDE.md 更新一次，之后重复 `sync` 零变化。

### 追溯

- 需求：AC-ENV-EXT-09。
- 规范：`spec/agents-md.md`「两档授权语义的『外部环境定义』硬红线条目」、`spec/change-management.md`「外部环境定义硬红线」。
- 测试：`core-S08-test-cases.md`「生成指令『外部环境定义』硬红线测试用例（external-env-definition）」。

## S08 升级和重复同步两款 CLI 的项目资产

### 场景目标

升级规则和入口，同时保护用户文件，防止混用新旧版本。

### 参与者

用户、sync、注册表、制品清单、项目资产事务。

### 前置条件

存在有效项目配置和已安装 CLI。可有旧托管清单、用户 Hook 与原生技能。

### 成功后置条件

所有已选工具使用相容资产，未选工具保持不变。同步戳反映已验证的字节，运行中的旧入口不再算作新版本证据。

### 时序图

```mermaid
sequenceDiagram
    participant S as sync
    participant R as 注册表与制品清单
    participant T as 资产事务
    participant P as 项目
    S->>R: 严格解析配置并校验包内源
    R-->>S: 所有目标和期望摘要
    S->>T: 与在盘内容及旧清单比较
    T->>P: 预检归属，保存待改目标前态
    alt 托管内容可更新
        T->>P: 替换变动项，读回全部目标
        T->>P: 提交归属清单和同步戳
        S-->>S: 提示变动宿主需重开会话
    else 冲突或写入异常
        T->>P: 撤回本次写入
        T-->>S: 返回失败路径和恢复情况
    end
```

### 步骤说明

1. 相同版本也核对实际内容。已证明托管的缺失文件可补齐。仅在当前内容符合旧清单或目标内容时自动更新原文件。
2. 解析 Hook 对象时保留非托管成员和用户禁用状态。共享技能按目录内的托管文件划分，禁止整体删除用户目录。
3. 重跑对稳定输入不重复事件、技能与说明。同步戳中的时间按原语义处理，不能用时间判断守卫就绪。

### 异常与边界

#### EX-8.401：用户修改托管入口

指出发生漂移的相对路径，保留现有内容并要求核对归属。

#### EX-8.402：第二端写入失败

即使第一端已写入也恢复第一端及共用文件，不提交新同步戳。

#### EX-8.403：未选两端

历史工具集合使用原同步行为，不因发现 .agents 或 .pi 自动增加宿主。

### 追溯

AC-AP-02、AC-AP-03，UT-S08-115、UT-S08-116、ST-S08-115、ST-S08-116。对应功能规格 §2.132 与 `core-S08-test-cases.md`。
